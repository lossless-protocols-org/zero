/**
 * The one place zero Pro is sold (3.0): what it adds, what stays free, and
 * both plans (yearly, then monthly) with price and terms in full before the button. The
 * store here is a script; the sheet, its hooks and the entitlement gate are real.
 */
import React from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {DeviceEventEmitter, Dimensions, Linking, StyleSheet} from 'react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {PRIVACY_POLICY_URL, TERMS_URL} from '../../../../../src/constants/links';
import {formatDisplayDate} from '../../../../../src/platform/dateFormat';
import {UpgradeSheet} from '../../../../../src/features/pro/sheets/UpgradeSheet';
import {nativeBilling} from '../../../../../src/pro/billing';
import type {StoreProduct} from '../../../../../src/pro/schema';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {nextStoreAnswer, resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import type {FakeBilling} from '../../../../harness/fakeBilling';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
// As if two features had shipped; `search` has no line on the sheet, and the rest are not built.
// Read through a getter, so a case can ship this build's real list instead.
const TWO_SHIPPED = ['accounts', 'recurring', 'search'];
let mockShipped: readonly string[] = TWO_SHIPPED;
jest.mock('../../../../../src/pro/features', () => ({
  ...jest.requireActual('../../../../../src/pro/features'),
  get SHIPPED_PRO_FEATURES() {
    return mockShipped;
  },
}));
jest.mock('../../../../../src/pro/billing', () => ({
  nativeBilling: require('../../../../harness/fakeBilling').createFakeBilling(),
}));
// Whether the launch price runs, read through a getter so a case can end it. Its own suites
// (UpgradeSheet.launchPrice*) cover the real dates.
let mockLaunchOn = true;
jest.mock('../../../../../src/pro/launchPrice', () => ({
  LAUNCH_PRICE_ENDS_ON_MS: Date.UTC(2027, 1, 1, 12),
  launchPriceLastDay: () => '2027-01-31',
  isLaunchPriceOn: () => mockLaunchOn,
}));

// The store of this suite: the fake the mock above put in place of the native one.
const billing = nativeBilling as FakeBilling;
const NOW = new Date(2026, 10, 10, 12, 0, 0);

const product = (id: string, more: Partial<StoreProduct> = {}): StoreProduct => ({
  id,
  displayPrice: '$1',
  currencyCode: 'USD',
  priceMicros: null,
  period: 'month',
  trialDays: null,
  offerToken: null,
  ...more,
});
const MONTHLY = product('zero_pro_monthly', {displayPrice: '$2.99', period: 'month', trialDays: 14});
const YEARLY = product('zero_pro_yearly', {
  displayPrice: '$19.99',
  priceMicros: 19_990_000,
  period: 'year',
  trialDays: 14,
});

beforeEach(() => {
  jest.useFakeTimers({now: NOW, advanceTimers: true});
  billing.products = [MONTHLY, YEARLY];
  mockLaunchOn = true;
  billing.isAvailable = async () => true;
  billing.calls.length = 0;
  jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
  setMockTranslations({
    'pro.trialLineIos': 'Free for {{days}} days, then {{price}} from {{date}} in the App Store',
    'pro.trialLineYearlyIos': 'Free for {{days}} days, then {{price}} a year from {{date}} in the App Store',
    'pro.pricePerMonth': '{{price}} a month',
    'pro.pricePerYear': '{{price}} a year',
    'pro.launchPriceNote': 'Launch price until {{date}}',
    // USD has a regular price (src/pro/regularPrice.ts), so its card reads this note.
    'pro.launchPriceNoteRegular': 'Launch price until {{date}}, then {{regular}} from {{nextDay}}; keep {{price}}',
  });
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  resetDialogs();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const open = async () => {
  await renderInApp(<UpgradeSheet sheetId="upgrade-sheet" />);
  await waitFor(() => expect(screen.queryByLabelText('pro.loading')).toBeNull());
};
const headers = () => screen.getAllByRole('header').map(node => node.props['children'] as string);
// The plans offered, top to bottom, by the name each choice is read out with.
const plans = () => screen.getAllByRole('radio').map(node => node.props['accessibilityLabel'] as string);
const choose = (title: string) => fireEvent.press(screen.getByRole('radio', {name: new RegExp(`^${title}`)}));

// The system text size, as the native side reports it (see useLargeText.test.tsx). Jest's own is 2.
const textSize = (fontScale: number) =>
  act(() => {
    const pixels = {width: 1080, height: 2400, scale: 2.625, fontScale, densityDpi: 420};
    DeviceEventEmitter.emit('didUpdateDimensions', {windowPhysicalPixels: pixels, screenPhysicalPixels: pixels});
  });
beforeAll(() => {
  Dimensions.get('window'); // React Native subscribes to the native event only once Dimensions is read
});

it('says what Pro adds and what stays free before any price', async () => {
  await open();
  for (const key of ['pro.leadShort', 'pro.adds', 'pro.featureAccounts', 'pro.featureRecurring']) {
    expect(screen.getByText(key)).toBeTruthy();
  }
});

it('P5-U1: each feature shows its name only; what it does is in its spoken label', async () => {
  await open();
  expect(screen.queryByText('pro.featureAccountsMore')).toBeNull();
  expect(screen.getByLabelText('pro.featureAccounts. pro.featureAccountsMore')).toBeTruthy();
});

it('PRO-1: lists what this build does in the board’s order (a-pro), whatever order it shipped in', async () => {
  mockShipped = (jest.requireActual('../../../../../src/pro/features') as {SHIPPED_PRO_FEATURES: string[]})
    .SHIPPED_PRO_FEATURES; // the real module's own export
  try {
    await open();
    const lines = screen
      .getAllByText(/^pro\.feature[A-Za-z]+$/)
      .map(node => node.props['children'] as string) // each line's text is its copy key
      .filter(key => !key.endsWith('More'));
    expect(lines).toEqual([
      'pro.featureAccounts',
      'pro.featureRecurring',
      'pro.featureIncome',
      'pro.featureBackup',
      'pro.featureMonthStart',
      'pro.featureTrends',
      'pro.featureReports',
    ]);
  } finally {
    mockShipped = TWO_SHIPPED;
  }
});

it('lists only what this build does: a feature that has not shipped is not promised', async () => {
  await open();
  expect(screen.queryByText('pro.featureIncome')).toBeNull();
  expect(screen.queryByText('pro.featureBackup')).toBeNull();
});

it('while a payment is clearing it says so and sells nothing more', async () => {
  await act(async () => setEntitlement({state: 'pending', productId: 'zero_pro_yearly'}));
  await open();
  expect(screen.getByText('pro.pending')).toBeTruthy();
  expect(screen.queryByText('pro.monthly')).toBeNull();
  expect(screen.queryByText('pro.yearly')).toBeNull();
  // Restore is still there: it is how a cleared payment is picked up by hand.
  expect(screen.getByRole('button', {name: 'pro.restore'})).toBeTruthy();
});

it('prints the trial with the date of the first charge and the store’s own price', async () => {
  await open();
  await choose('pro.monthly');
  const line = screen.getByText(/^Free for 14 days, then \$2\.99 from /);
  // Fourteen days after 10 November.
  expect(line.props['children']).toMatch(/24/);
  expect(line.props['children']).toMatch(/Nov/);
  expect(screen.getByText('$2.99 a month')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'pro.startTrial, pro.monthly'})).toBeTruthy();
});

it('prints the yearly trial the same way, with the yearly price and "a year"', async () => {
  await open();
  const line = screen.getByText(/^Free for 14 days, then \$19\.99 a year from /);
  expect(line.props['children']).toMatch(/24/);
  expect(screen.getByText('$19.99 a year')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'pro.startTrial, pro.yearly'})).toBeTruthy();
});

// Store rules: the billed yearly amount is the price; never a per-month equivalent, a percentage
// or a struck-through price. The launch note also names it (round 3, ruling 2); the regular price
// is its own figure, checked in UpgradeSheet.launchPrice.test.tsx.
it('the yearly card shows only the billed yearly amount: no monthly figure, no percentage', async () => {
  await open();
  const nodes = screen.getAllByText(/./);
  // Each Text's own content; the sheet's lines are plain strings.
  const texts = nodes.map(node => String(node.props['children']));
  expect(texts.filter(text => text.includes('$19.99'))).toEqual([
    '$19.99 a year',
    expect.stringMatching(/^Launch price until .*keep \$19\.99$/),
    expect.stringMatching(/^Free for 14 days, then \$19\.99 a year from /),
  ]);
  expect(texts.some(text => text.includes('%'))).toBe(false);
  const struck = nodes.filter(node => StyleSheet.flatten(node.props['style'])?.textDecorationLine);
  expect(struck).toEqual([]);
});

it('while the launch price runs the yearly card says until when, as the local last day', async () => {
  await open();
  const date = formatDisplayDate('2027-01-31', 'date');
  expect(date).toMatch(/31/);
  const next = formatDisplayDate('2027-02-01', 'date');
  expect(screen.getByText(`Launch price until ${date}, then $24.99 from ${next}; keep $19.99`)).toBeTruthy();
  // One note, on the yearly card only.
  expect(screen.getAllByText(/^Launch price/)).toHaveLength(1);
});

it('once the launch price has ended there is no note', async () => {
  mockLaunchOn = false;
  await open();
  expect(screen.getByText('$19.99 a year')).toBeTruthy();
  expect(screen.queryByText(/^Launch price/)).toBeNull();
});

it('a buyer with no trial is told it renews, and the button says Subscribe', async () => {
  billing.products = [
    {...MONTHLY, trialDays: null},
    {...YEARLY, trialDays: null},
  ];
  await open();
  expect(screen.getByText('pro.renewLineYearlyIos')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'pro.subscribe, pro.yearly'})).toBeTruthy();
  await choose('pro.monthly');
  expect(screen.getByText('pro.renewLineIos')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'pro.subscribe, pro.monthly'})).toBeTruthy();
  expect(screen.queryByRole('button', {name: /pro\.startTrial/})).toBeNull();
});

it('shows yearly first, then monthly, in every currency', async () => {
  await open();
  expect(plans()).toEqual([expect.stringMatching(/^pro\.yearly, /), expect.stringMatching(/^pro\.monthly, /)]);
  await screen.unmount();
  billing.products = [
    {...MONTHLY, currencyCode: 'INR'},
    {...YEARLY, currencyCode: 'INR'},
  ];
  await open();
  expect(plans()).toEqual([expect.stringMatching(/^pro\.yearly, /), expect.stringMatching(/^pro\.monthly, /)]);
  expect(headers()).toEqual(['pro.title', 'pro.adds']);
});

it('draws the one plan the store returned, chosen, when it has only one', async () => {
  billing.products = [MONTHLY];
  await open();
  expect(plans()).toEqual([expect.stringMatching(/^pro\.monthly, /)]);
  expect(screen.getByRole('radio').props['accessibilityState']).toMatchObject({checked: true});
  expect(screen.getByRole('button', {name: 'pro.startTrial, pro.monthly'})).toBeTruthy();
});

// Owner, 2026-12-14 (Moto): "the action buttons are not visible properly, too much text". Two
// cards side by side squeezed each plan's terms into a narrow column, and the yearly button sat
// below the fold. The plans are now a choice, and one button buys the chosen one.
describe('one choice, one button (owner 2026-12-14)', () => {
  it('yearly is chosen first; its price and its terms are the ones by the button', async () => {
    await open();
    const [yearly, monthly] = screen.getAllByRole('radio');
    expect(yearly?.props['accessibilityState']).toMatchObject({checked: true});
    expect(monthly?.props['accessibilityState']).toMatchObject({checked: false});
    expect(screen.getAllByRole('button', {name: /^pro\.(startTrial|subscribe), /})).toHaveLength(1);
    expect(screen.getByRole('button', {name: 'pro.startTrial, pro.yearly'})).toBeTruthy();
  });

  it('shows the terms of the chosen plan only: one terms line, never two', async () => {
    await open();
    expect(screen.getAllByText(/^Free for 14 days/)).toHaveLength(1);
    expect(screen.getByText(/^Free for 14 days, then \$19\.99 a year/)).toBeTruthy();
    await choose('pro.monthly');
    expect(screen.getAllByText(/^Free for 14 days/)).toHaveLength(1);
    expect(screen.getByText(/^Free for 14 days, then \$2\.99 from/)).toBeTruthy();
  });

  it('buys the plan that is chosen', async () => {
    nextStoreAnswer({state: 'trial', productId: 'zero_pro_monthly'}, {kind: 'known', records: 1});
    await open();
    await choose('pro.monthly');
    expect(screen.getAllByRole('radio')[1]?.props['accessibilityState']).toMatchObject({checked: true});
    await fireEvent.press(screen.getByRole('button', {name: 'pro.startTrial, pro.monthly'}));
    await waitFor(() => expect(dialogsSaid()).toEqual(['success: pro.purchased']));
    expect(billing.calls).toContain('purchase zero_pro_monthly');
    expect(billing.calls).not.toContain('purchase zero_pro_yearly');
  });

  it('the launch price note sits with the yearly plan, not under the button', async () => {
    await open();
    const [yearly] = screen.getAllByRole('radio');
    expect(yearly).toContainElement(screen.getByText(/^Launch price until/));
  });
});

it('says purchases follow the store account, and links the terms and the privacy policy', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await open();
  expect(screen.getByText('pro.accountNote')).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', {name: 'pro.terms'}));
  await fireEvent.press(screen.getByRole('link', {name: 'pro.privacy'}));
  expect(openURL.mock.calls.map(([url]) => url)).toEqual([TERMS_URL, PRIVACY_POLICY_URL]);
});

// Moto g84 (fix run 2026-12-13): the body was React Native's own ScrollView, the sheet's drag took
// every swipe, and the yearly button sat under the navigation bar. The body is the sheet's own
// ScrollView (wired to the drag), and gives way to the sheet's height. The buy button is pinned under
// it (owner 2026-12-14), so it is on screen without a scroll; at large text, where a pinned footer
// would take the sheet, it scrolls with the body instead, still reachable.
describe('the buy button is always reachable', () => {
  afterEach(() => textSize(2));

  it('scrolls its body with the sheet’s own ScrollView', async () => {
    await open();
    const body = screen.getByTestId('upgrade-body');
    expect(body.type).toBe('RCTScrollView');
    expect(body.props['simultaneousHandlers']).toBeDefined();
    expect(body.props['bounces']).toBe(false);
    expect(StyleSheet.flatten(body.props['style'])).toMatchObject({flexShrink: 1});
  });

  it('at the usual text size the button, its terms and the links are pinned under the body', async () => {
    await textSize(1);
    await open();
    const body = screen.getByTestId('upgrade-body');
    const bar = screen.getByTestId('upgrade-buy-bar');
    expect(body).not.toContainElement(bar);
    expect(bar).toContainElement(screen.getByRole('button', {name: 'pro.startTrial, pro.yearly'}));
    expect(bar).toContainElement(screen.getByText(/^Free for 14 days, then \$19\.99 a year/));
    expect(bar).toContainElement(screen.getByRole('button', {name: 'pro.restore'}));
    expect(bar).toContainElement(screen.getByRole('link', {name: 'pro.privacy'}));
  });

  it('at large text the button scrolls with the body', async () => {
    await textSize(2);
    await open();
    const body = screen.getByTestId('upgrade-body');
    expect(body).toContainElement(screen.getByRole('button', {name: 'pro.startTrial, pro.yearly'}));
    expect(body).toContainElement(screen.getByRole('link', {name: 'pro.privacy'}));
  });
});

// N189 (design audit 2026-12): 13 sp text plus a 14 hitSlop was about 46 tall; each link is a 48 box now.
it('the terms and privacy links are each at least a 48 box', async () => {
  await open();
  for (const name of ['pro.terms', 'pro.privacy']) {
    const link = screen.getByRole('link', {name});
    expect(StyleSheet.flatten(link.props['style'])).toMatchObject({minHeight: 48, minWidth: 48});
  }
});

it('buys what is tapped, announces Pro, and closes', async () => {
  nextStoreAnswer({state: 'trial', productId: 'zero_pro_yearly'}, {kind: 'known', records: 1});
  await open();
  await fireEvent.press(screen.getByRole('button', {name: 'pro.startTrial, pro.yearly'}));
  await waitFor(() => expect(dialogsSaid()).toEqual(['success: pro.purchased']));
  expect(billing.calls).toContain('purchase zero_pro_yearly');
  expect(SheetManager.hide).toHaveBeenCalledWith('upgrade-sheet');
});

it('restores from the sheet', async () => {
  nextStoreAnswer({}, {kind: 'known', records: 0});
  await open();
  await fireEvent.press(screen.getByRole('button', {name: 'pro.restore'}));
  await waitFor(() => expect(dialogsSaid()).toEqual(['info: pro.nothingToRestore']));
});

// G-08 (iOS sim 2/2, iPhone 16 TestFlight): the app's dialog was presented over the sheet's own Modal;
// iOS refused it, "You have zero Pro" sat in the sheet, and after Close the app took no taps until a
// relaunch. Only one window at a time: the sheet is hidden, and gone, before the dialog is asked for.
describe('one window at a time (G-08)', () => {
  const hiddenFirst = () => {
    const order: string[] = [];
    jest.mocked(SheetManager.hide).mockImplementation(async () => {
      order.push(`hidden after ${dialogsSaid().length} said`);
    });
    return order;
  };

  it('a purchase: the sheet is gone before "you have zero Pro" is said', async () => {
    nextStoreAnswer({state: 'trial', productId: 'zero_pro_yearly'}, {kind: 'known', records: 1});
    const order = hiddenFirst();
    await open();
    await fireEvent.press(screen.getByRole('button', {name: 'pro.startTrial, pro.yearly'}));
    await waitFor(() => expect(dialogsSaid()).toEqual(['success: pro.purchased']));
    expect(order).toEqual(['hidden after 0 said']);
    expect(SheetManager.hide).toHaveBeenCalledWith('upgrade-sheet');
  });

  it('a restore: the sheet is gone before the answer is said', async () => {
    nextStoreAnswer({}, {kind: 'known', records: 0});
    const order = hiddenFirst();
    await open();
    await fireEvent.press(screen.getByRole('button', {name: 'pro.restore'}));
    await waitFor(() => expect(dialogsSaid()).toEqual(['info: pro.nothingToRestore']));
    expect(order).toEqual(['hidden after 0 said']);
  });
});

it('a build with no store sells nothing and says so: no price, no Restore', async () => {
  billing.isAvailable = async () => false;
  await open();
  expect(screen.getByText('pro.unavailable')).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'pro.restore'})).toBeNull();
  expect(screen.queryByText('pro.monthly')).toBeNull();
  // What Pro is can still be read.
  expect(screen.getByText('pro.featureAccounts')).toBeTruthy();
});

it('a store that returns nothing is said plainly, with a way to ask again', async () => {
  billing.products = [];
  await open();
  expect(screen.getByText('pro.noProducts')).toBeTruthy();
  billing.products = [YEARLY];
  await fireEvent.press(screen.getByRole('button', {name: 'pro.tryAgain'}));
  await waitFor(() => expect(screen.getByRole('button', {name: 'pro.startTrial, pro.yearly'})).toBeTruthy());
});

// B122 (audit 2026-12-24): with nothing to sell them, an owner offline was still told the store did not answer.
it.each(['subscribed', 'trial', 'grace', 'onHold'] as const)(
  'a %s user whose store returns nothing is not told so: there is nothing to buy',
  async state => {
    billing.products = [];
    await act(async () => setEntitlement({state, productId: 'zero_pro_monthly'}));
    await open();
    expect(screen.getByText(state === 'onHold' ? 'pro.onHoldTitle' : 'pro.youHave')).toBeTruthy();
    expect(screen.queryByText('pro.noProducts')).toBeNull();
    expect(screen.queryByRole('button', {name: 'pro.tryAgain'})).toBeNull();
    expect(screen.getByRole('button', {name: 'pro.restore'})).toBeTruthy();
  },
);

it.each(['trial', 'subscribed', 'grace'] as const)('a %s user is offered no second plan', async state => {
  await act(async () => setEntitlement({state, productId: 'zero_pro_monthly'}));
  await open();
  expect(screen.queryByText('pro.monthly')).toBeNull();
  expect(screen.queryByText('pro.yearly')).toBeNull();
  expect(screen.queryByRole('button', {name: /pro\.(startTrial|subscribe)/})).toBeNull();
});

it('every control has a role and a name a screen reader can say', async () => {
  await open();
  for (const role of ['button', 'link'] as const) {
    expect(screen.getAllByRole(role, {name: /.+/})).toHaveLength(screen.getAllByRole(role).length);
  }
  // One buy button, restore, and the sheet's own close button; the two plans; the two links.
  expect(screen.getAllByRole('button').length).toBeGreaterThanOrEqual(3);
  expect(screen.getAllByRole('radio', {name: /.+/})).toHaveLength(2);
  expect(screen.getAllByRole('link')).toHaveLength(2);
});

it('closes on its close button', async () => {
  await open();
  await fireEvent.press(screen.getByLabelText('close-sheet'));
  expect(SheetManager.hide).toHaveBeenCalledWith('upgrade-sheet');
});

describe('U1: an owner is told what they have before anything is sold', () => {
  it('an owner reads what they have, not the sales lead, and Restore stays', async () => {
    await act(async () => setEntitlement({state: 'subscribed', productId: 'zero_pro_yearly'}));
    await open();
    expect(screen.getByText('pro.whatYouHave')).toBeTruthy();
    expect(screen.queryByText('pro.adds')).toBeNull();
    expect(screen.queryByText('pro.leadShort')).toBeNull();
    expect(screen.getByRole('button', {name: 'pro.restore'})).toBeTruthy();
  });

  it.each([
    ['subscribed', 'pro.statusSubscribed'],
    ['trial', 'pro.statusTrial'],
    ['grace', 'pro.statusGrace'],
  ] as const)('a %s user sees the owned block and a way to manage it in the store', async (state, status) => {
    await act(async () => setEntitlement({state, productId: 'zero_pro_monthly'}));
    await open();
    expect(screen.getByText('pro.youHave')).toBeTruthy();
    expect(screen.getByText(status)).toBeTruthy();
    // The test platform is iOS.
    await fireEvent.press(screen.getByRole('button', {name: 'pro.manageInAppStore'}));
    expect(billing.calls).toContain('openManageSubscriptions');
  });

  it('a user without Pro still reads the sales lead and no owned block', async () => {
    await open();
    expect(screen.getByText('pro.leadShort')).toBeTruthy();
    expect(screen.getByText('pro.adds')).toBeTruthy();
    expect(screen.queryByText('pro.youHave')).toBeNull();
  });
});

// Moto walk 2026-12-22 (B-32): a buyer whose card failed was shown the plain sales sheet, with
// Subscribe for a plan they already have. The way back is the store's own page, not a second plan.
describe('a subscription on hold', () => {
  const onHold = async () => {
    await act(async () => setEntitlement({state: 'onHold', productId: 'zero_pro_monthly'}));
    await open();
  };

  it('says it is on hold and why, and opens the store’s page to fix it', async () => {
    await onHold();
    expect(headers()).toContain('pro.onHoldTitle');
    expect(screen.getByText('pro.statusOnHold')).toBeTruthy();
    expect(screen.queryByText('pro.youHave')).toBeNull();
    await fireEvent.press(screen.getByRole('button', {name: 'pro.manageInAppStore'}));
    expect(billing.calls).toContain('openManageSubscriptions');
  });

  it('sells no second plan, and Restore stays', async () => {
    await onHold();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.queryByRole('button', {name: /^pro\.(subscribe|startTrial)/})).toBeNull();
    expect(screen.queryByText('pro.leadShort')).toBeNull();
    expect(screen.getByRole('button', {name: 'pro.restore'})).toBeTruthy();
  });

  it('is still told what Pro adds, not what they have: it is off', async () => {
    await onHold();
    expect(screen.getByText('pro.adds')).toBeTruthy();
    expect(screen.queryByText('pro.whatYouHave')).toBeNull();
  });
});
