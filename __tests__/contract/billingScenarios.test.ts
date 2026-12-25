/**
 * contracts/billing-scenarios.json from the app's side (3.0). Each platform
 * turns its own store facts into an answer (Swift: ios/ZeroBilling, checked by
 * BillingScenariosTests; Kotlin: android/app/src/play, PlayAnswerScenariosTest). Here: every answer in the
 * fixture is one the app accepts as it stands, and it means what the fixture
 * says for Pro. So the native side and the app cannot read one situation
 * differently, and a status or key renamed on either side fails a suite.
 */
import fs from 'node:fs';
import {NO_ENTITLEMENT, reduce} from '../../src/pro/entitlement';
import {productKind, productPeriod} from '../../src/pro/products';
import {parseStoreAnswer, type Entitlement, type EntitlementState} from '../../src/pro/schema';
import {fromRoot} from '../harness/paths';

type Platform = 'ios' | 'android';

interface Scenario {
  name: string;
  ios?: {facts: unknown[]; answer: unknown};
  android?: {facts: unknown[]; answer: unknown};
  /** The state, and the product it comes from where the scenario names one (two subscriptions held). */
  entitlement: {state: EntitlementState; productId?: string};
  whenProBefore: {renewingMonthly: EntitlementState; renewingYearly: EntitlementState};
}

interface Fixture {
  nowMs: number;
  products: Partial<Record<Platform, {subscription: string[]}>>;
  scenarios: Scenario[];
}

// The repository's own fixture; the assertions below are what check its shape.
const fixture = JSON.parse(fs.readFileSync(fromRoot('contracts', 'billing-scenarios.json'), 'utf8')) as Fixture;

const PLATFORMS: Platform[] = ['ios', 'android'];
const cases = fixture.scenarios.flatMap(scenario =>
  PLATFORMS.flatMap(platform => {
    const side = scenario[platform];
    return side
      ? [
          {
            label: `${platform}: ${scenario.name}`,
            platform,
            answer: side.answer,
            expected: scenario.entitlement,
            whenProBefore: scenario.whenProBefore,
          },
        ]
      : [];
  }),
);

/**
 * How many scenarios each store has (B-05). Written out, not counted from the fixture: a side
 * whose key is misspelt is skipped by the suite of that platform, so each suite states the
 * number it must have checked (PlayAnswerScenariosTest.kt, BillingScenariosTests.swift) and
 * this one that the two add up. Adding a scenario means changing the number in two suites.
 */
const IOS_SCENARIOS = 26;
const ANDROID_SCENARIOS = 14;

it('has scenarios to check, each named once', () => {
  expect(cases.length).toBe(IOS_SCENARIOS + ANDROID_SCENARIOS);
  expect(cases.filter(({platform}) => platform === 'ios')).toHaveLength(IOS_SCENARIOS);
  expect(cases.filter(({platform}) => platform === 'android')).toHaveLength(ANDROID_SCENARIOS);
  const names = fixture.scenarios.map(scenario => scenario.name);
  expect(new Set(names).size).toBe(names.length);
});

it('every scenario has exactly one store side, and nothing the suites do not read', () => {
  expect(fixture.scenarios).toHaveLength(IOS_SCENARIOS + ANDROID_SCENARIOS);
  const READ = ['name', 'ios', 'android', 'entitlement', 'whenProBefore', 'why'];
  for (const scenario of fixture.scenarios) {
    const sides = PLATFORMS.filter(platform => scenario[platform] !== undefined);
    expect({name: scenario.name, sides: sides.length}).toEqual({name: scenario.name, sides: 1});
    // A misspelt key ("andriod", "answr") would otherwise drop a check without failing anything.
    expect({name: scenario.name, unread: Object.keys(scenario).filter(key => !READ.includes(key))}).toEqual({
      name: scenario.name,
      unread: [],
    });
    for (const side of sides) {
      expect({name: scenario.name, keys: Object.keys(scenario[side] ?? {}).sort()}).toEqual({
        name: scenario.name,
        keys: ['answer', 'facts'],
      });
    }
  }
});

it('names the products the app sells: a monthly and a yearly subscription on each store, nothing else', () => {
  // Pricing change 2026-12-13: no one-time purchase. Each store lists its own ids, monthly first.
  expect(fixture.products).toEqual({
    ios: {subscription: ['zero_pro_monthly', 'zero_pro_yearly']},
    android: {subscription: ['zero_pro', 'zero_pro_yearly']},
  });
  for (const products of Object.values(fixture.products)) {
    expect(products.subscription.map(productKind)).toEqual(['subscription', 'subscription']);
    expect(products.subscription.map(productPeriod)).toEqual(['month', 'year']);
  }
});

it('has a scenario on each store for the yearly plan and for two subscriptions held at once', () => {
  const names = (platform: Platform) =>
    fixture.scenarios.filter(scenario => scenario[platform] !== undefined).map(scenario => scenario.name);
  for (const platform of PLATFORMS) {
    const prefix = platform === 'android' ? 'play: ' : '';
    expect(names(platform)).toEqual(
      expect.arrayContaining(
        ['yearly in its free trial', 'yearly paid and renewing', 'yearly refunded', 'two subscriptions held'].map(
          name => prefix + name,
        ),
      ),
    );
  }
});

const DAY_MS = 86_400_000;

/** The two phones that had Pro (the fixture's `about` says which). */
const proBefore = (platform: Platform): {renewingMonthly: Entitlement; renewingYearly: Entitlement} => {
  const [monthly, yearly] = fixture.products[platform]?.subscription ?? [];
  if (!monthly || !yearly) {
    throw new Error(`the fixture names no ${platform} products`);
  }
  const renewing = (productId: string): Entitlement => ({
    ...NO_ENTITLEMENT,
    state: 'subscribed',
    productId,
    // Google Play's client reports no end date, so none is ever stored there.
    expiresAtMs: platform === 'ios' ? fixture.nowMs - DAY_MS : null,
    willRenew: true,
  });
  return {renewingMonthly: renewing(monthly), renewingYearly: renewing(yearly)};
};

describe.each(cases)('$label', ({platform, answer, expected, whenProBefore}) => {
  it('is an answer the app accepts exactly as written', () => {
    // Anything the app could not read would come back as {kind: 'unknown', reason: 'malformed'}.
    expect(parseStoreAnswer(JSON.stringify(answer))).toEqual(answer);
  });

  it('means what the fixture says for a phone that never had Pro', () => {
    const next = reduce(parseStoreAnswer(JSON.stringify(answer)), NO_ENTITLEMENT, fixture.nowMs);
    const {state, productId} = next;
    expect('productId' in expected ? {state, productId} : {state}).toEqual(expected);
  });

  // The half that costs a buyer something: what the same answer does to a phone that has Pro.
  it('means what the fixture says for a phone that had Pro', () => {
    const before = proBefore(platform);
    const after = (last: Entitlement) => reduce(parseStoreAnswer(JSON.stringify(answer)), last, fixture.nowMs).state;
    expect({
      renewingMonthly: after(before.renewingMonthly),
      renewingYearly: after(before.renewingYearly),
    }).toEqual(whenProBefore);
  });
});
