/**
 * What crosses into src/pro is checked where it enters (3.0). The rule every
 * reader here follows: something unreadable is "the store did not say", never
 * "the store said no" (law L3).
 */
import {parseEntitlement, parsePurchaseOutcome, parseStoreAnswer, parseStoreProducts} from '../../../src/pro/schema';

const RECORD = {productId: 'zero_pro', status: 'active', expiresAtMs: null, willRenew: true, verified: true};
const GARBLED = [undefined, null, '', 'not json', '{', '42', '"text"', '[]', '{}', 'null'];

describe('the store answer', () => {
  it('reads a known answer with its records', () => {
    const answer = {
      kind: 'known',
      entitlements: [RECORD, {...RECORD, status: 'pending', expiresAtMs: 1_800_000_000_000}],
    };
    expect(parseStoreAnswer(JSON.stringify(answer))).toEqual(answer);
  });

  it('reads "cannot say" with its reason', () => {
    expect(parseStoreAnswer('{"kind":"unknown","reason":"network"}')).toEqual({kind: 'unknown', reason: 'network'});
  });

  it.each(GARBLED)('treats %p as "cannot say"', json => {
    expect(parseStoreAnswer(json)).toEqual({kind: 'unknown', reason: 'malformed'});
  });

  it.each([
    ['a status it does not know', {...RECORD, status: 'paused'}],
    ['a missing verification flag', {productId: 'zero_pro', status: 'active', expiresAtMs: null, willRenew: null}],
    ['an end date that is not a number', {...RECORD, expiresAtMs: 'tomorrow'}],
    ['a record that is not an object', 42],
  ])('treats an answer holding %s as "cannot say", not as fewer purchases', (_what, record) => {
    const answer = {kind: 'known', entitlements: [RECORD, record]};
    expect(parseStoreAnswer(JSON.stringify(answer))).toEqual({kind: 'unknown', reason: 'malformed'});
  });
});

describe('the products on offer', () => {
  const MONTHLY = {
    id: 'zero_pro',
    displayPrice: '₹99.00',
    currencyCode: 'INR',
    priceMicros: 99_000_000,
    period: 'month',
    trialDays: 14,
    offerToken: 'token',
  };
  const YEARLY = {
    id: 'zero_pro_yearly',
    displayPrice: '₹999.00',
    currencyCode: 'INR',
    priceMicros: 999_000_000,
    period: 'year',
    trialDays: 14,
    offerToken: 'token-yearly',
  };
  /** What a one-time purchase looked like: it renews never, so zero does not offer it. */
  const ONE_TIME = {
    id: 'zero_pro_lifetime',
    displayPrice: '₹1,199.00',
    currencyCode: 'INR',
    period: null,
    trialDays: null,
    offerToken: null,
  };

  it('reads the list as the store gave it, price text untouched', () => {
    expect(parseStoreProducts(JSON.stringify([MONTHLY, YEARLY]))).toEqual([MONTHLY, YEARLY]);
  });

  it.each([
    ['no period', ONE_TIME],
    ['a period zero does not sell', {...YEARLY, period: 'week'}],
    ['a trial of no days', {...YEARLY, trialDays: 0}],
    ['no price', {...YEARLY, displayPrice: undefined}],
  ])('leaves out a product with %s and keeps the rest', (_what, product) => {
    expect(parseStoreProducts(JSON.stringify([MONTHLY, product, YEARLY]))).toEqual([MONTHLY, YEARLY]);
  });

  // The numeric price only decides whether the sheet names the regular price: one that is
  // missing or does not read as whole millionths keeps the product, with no number.
  it.each([
    ['missing', (({priceMicros: _gone, ...rest}) => rest)(YEARLY)],
    ['null', {...YEARLY, priceMicros: null}],
    ['text', {...YEARLY, priceMicros: '999000000'}],
    ['a fraction', {...YEARLY, priceMicros: 999.99}],
    ['negative', {...YEARLY, priceMicros: -1}],
    ['past what JSON keeps exact', {...YEARLY, priceMicros: 2 ** 60}],
  ])('keeps a product whose numeric price is %s, with no number', (_what, product) => {
    expect(parseStoreProducts(JSON.stringify([MONTHLY, product]))).toEqual([MONTHLY, {...YEARLY, priceMicros: null}]);
  });

  it.each([...GARBLED, JSON.stringify([{...MONTHLY, trialDays: 0}]), JSON.stringify([ONE_TIME])])(
    'offers nothing for %p',
    json => {
      expect(parseStoreProducts(json)).toEqual([]);
    },
  );
});

describe('how a purchase ended', () => {
  it.each(['purchased', 'pending', 'cancelled', 'alreadyOwned', 'unavailable', 'failed'] as const)(
    'reads %s',
    value => {
      expect(parsePurchaseOutcome(value)).toBe(value);
    },
  );

  it.each([undefined, null, '', 'ok', 'PURCHASED', '{"outcome":"purchased"}'])('reads %p as failed', value => {
    expect(parsePurchaseOutcome(value)).toBe('failed');
  });
});

describe('the stored entitlement', () => {
  const STORED = {
    state: 'subscribed',
    productId: 'zero_pro_monthly',
    expiresAtMs: 1_800_000_000_000,
    willRenew: true,
    endedAtMs: null,
  };

  it('reads back what was stored', () => {
    expect(parseEntitlement(JSON.stringify(STORED))).toEqual(STORED);
  });

  it('reads a value stored before the pricing change, with its `alsoSubscribed`, as the same entitlement', () => {
    expect(parseEntitlement(JSON.stringify({...STORED, alsoSubscribed: false}))).toEqual(STORED);
  });

  // A lifetime purchase is no longer sold (2026-12-13): a stored `lifetime` reads as nothing
  // stored, so the phone starts from "none" and the next store answer decides.
  it.each([
    ...GARBLED,
    JSON.stringify({...STORED, state: 'gold'}),
    JSON.stringify({state: 'lifetime'}),
    JSON.stringify({...STORED, state: 'lifetime', productId: 'zero_pro_lifetime', alsoSubscribed: true}),
  ])('reads %p as nothing stored', json => {
    expect(parseEntitlement(json)).toBeUndefined();
  });
});

it('reads the App Store\'s "synced, bought nothing" answer as the restore says it (M5), and still as unknown', () => {
  // Byte for byte what BillingAnswer.afterRestore writes (BillingScenariosTests).
  const answer = parseStoreAnswer('{"kind":"unknown","reason":"noPurchases"}');
  expect(answer).toEqual({kind: 'unknown', reason: 'noPurchases'});
  const {restoreFoundNothing} = jest.requireActual<typeof import('../../../src/pro/entitlementStore')>(
    '../../../src/pro/entitlementStore',
  );
  expect(restoreFoundNothing(answer.kind === 'unknown' ? {kind: 'unknown', reason: answer.reason} : null)).toBe(true);
});
