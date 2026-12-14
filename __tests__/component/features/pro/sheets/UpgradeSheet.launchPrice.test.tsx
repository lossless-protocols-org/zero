/**
 * The launch price (pricing change 2026-12-13; round 3 ruling, same day): the yearly card says it
 * runs until 31 January 2027, named as a local day, never the end instant formatted in this
 * zone. Where zero knows the regular yearly price for the currency (src/pro/regularPrice.ts), it
 * also names it and the day it starts, 1 February; elsewhere only the last day. The launch price
 * is the store's own text. No percentage, no per-month figure, no struck-through price. People
 * who used zero before 3.0 also read a thank-you line. The real LAUNCH_PRICE_ENDS_ON_MS
 * (src/pro/launchPrice.ts), not a mock. Holds in any zone jest runs in; the zone-by-zone proof
 * is __tests__/integration/launchPriceZones.test.ts.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {act, screen, waitFor} from '@testing-library/react-native';
import {UpgradeSheet} from '../../../../../src/features/pro/sheets/UpgradeSheet';
import {nativeBilling} from '../../../../../src/pro/billing';
import type {StoreProduct} from '../../../../../src/pro/schema';
import {resetEntitlement} from '../../../../harness/mocks/entitlement';
import type {FakeBilling} from '../../../../harness/fakeBilling';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';
import {formatDisplayDate} from '../../../../../src/platform/dateFormat';
import en from '../../../../../src/i18n/locales/en.json';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/pro/billing', () => ({
  nativeBilling: require('../../../../harness/fakeBilling').createFakeBilling(),
}));
// The version this install first ran, read through a getter so a case can set it.
let mockFirstSeen: string | null = null;
jest.mock('../../../../../src/platform/firstSeenVersion', () => ({
  getFirstSeenVersion: () => mockFirstSeen,
}));

// Cast: jest.mock above replaces the native module with this fake.
const billing = nativeBilling as FakeBilling;

const product = (
  id: string,
  displayPrice: string,
  period: 'month' | 'year',
  currencyCode: string,
  priceMicros: number | null,
): StoreProduct => ({
  id,
  displayPrice,
  currencyCode,
  priceMicros,
  period,
  trialDays: null,
  offerToken: null,
});
/** A store answer: the yearly price as text and as the store's own number, in millionths. */
const store = (currencyCode: string, monthly: string, yearly: string, yearlyMicros: number | null): StoreProduct[] => [
  product('zero_pro_monthly', monthly, 'month', currencyCode, null),
  product('zero_pro_yearly', yearly, 'year', currencyCode, yearlyMicros),
];
const DATELESS = () => `Launch price until ${lastDay()}. Yours for as long as you stay subscribed.`;

beforeEach(() => {
  billing.products = store('USD', '$2.99', '$19.99', 19_990_000);
  billing.isAvailable = async () => true;
  mockFirstSeen = null;
  // The real English of these lines: this suite checks the sentences people read.
  setMockTranslations({
    'pro.pricePerYear': en.pro.pricePerYear,
    'pro.pricePerMonth': en.pro.pricePerMonth,
    'pro.launchPriceNote': en.pro.launchPriceNote,
    'pro.launchPriceNoteRegular': en.pro.launchPriceNoteRegular,
    'pro.launchThanks': en.pro.launchThanks,
  });
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.useRealTimers();
});

const openAt = async (now: Date) => {
  jest.useFakeTimers({now, advanceTimers: true});
  await renderInApp(<UpgradeSheet sheetId="upgrade-sheet" />);
  await waitFor(() => expect(screen.queryByLabelText('pro.loading')).toBeNull());
};
const lastDay = () => formatDisplayDate('2027-01-31', 'date');
const nextDay = () => formatDisplayDate('2027-02-01', 'date');
const JANUARY = new Date(2027, 0, 10, 12, 0, 0);
const withRegular = (regular: string, price: string) =>
  `Launch price until ${lastDay()}. From ${nextDay()} it's ${regular} a year. Start before then and keep ${price} while you stay subscribed.`;
const THANKS = 'Thank you for using zero before Pro.';

it('names the local last day, 31 January, and the local first day after it, 1 February', () => {
  expect(lastDay()).toMatch(/31/);
  expect(lastDay()).not.toMatch(/30|Feb/);
  expect(lastDay()).toMatch(/2027/);
  expect(nextDay()).toMatch(/1/);
  expect(nextDay()).toMatch(/Feb/);
  expect(nextDay()).toMatch(/2027/);
});

describe('the yearly card names the regular price where zero knows it', () => {
  it.each([
    ['USD', '$2.99', '$19.99', 19_990_000, '$24.99'],
    ['INR', '₹99.00', '₹699.00', 699_000_000, '₹899'],
    ['PHP', '₱99.00', '₱599.00', 599_000_000, '₱799'],
  ])('%s', async (currency, monthly, yearly, micros, regular) => {
    billing.products = store(currency, monthly, yearly, micros);
    await openAt(JANUARY);
    expect(screen.getByText(`${yearly} a year`)).toBeTruthy();
    expect(screen.getByText(withRegular(regular, yearly))).toBeTruthy();
    // One note, on the yearly card only.
    expect(screen.getAllByText(/^Launch price/)).toHaveLength(1);
  });

  it('a currency zero has no regular price for: only the last day', async () => {
    billing.products = store('CHF', 'CHF 2.90', 'CHF 19.00', 19_000_000);
    await openAt(JANUARY);
    expect(screen.getByText(DATELESS())).toBeTruthy();
    expect(screen.queryByText(/From .* it's/)).toBeNull();
  });

  // A currency is not a country: Apple bills about 100 countries in USD at their own prices and
  // euro countries may sit at €22.99. Only the planned launch figure earns the regular price.
  it.each([
    ['USD at another tier', 'USD', '$22.99', 22_990_000],
    ['USD at a hand-set low price', 'USD', '$6.99', 6_990_000],
    ['EUR at another tier', 'EUR', '€22.99', 22_990_000],
    ['USD with no numeric price', 'USD', '$19.99', null],
  ])('%s: only the last day, and never another price', async (_what, currency, yearly, micros) => {
    billing.products = store(currency, '2.99', yearly, micros);
    await openAt(JANUARY);
    expect(screen.getByText(`${yearly} a year`)).toBeTruthy();
    expect(screen.getByText(DATELESS())).toBeTruthy();
    expect(screen.queryByText(/From .* it's|24\.99|keep/)).toBeNull();
  });

  it('never a percentage, a per-month figure for yearly, or a struck-through price', async () => {
    await openAt(JANUARY);
    const nodes = screen.getAllByText(/./);
    // Each Text's own content; the sheet's lines are plain strings.
    const texts = nodes.map(node => String(node.props['children']));
    expect(texts.some(text => text.includes('%'))).toBe(false);
    expect(texts.filter(text => /a month/.test(text))).toEqual(['$2.99 a month']);
    const struck = nodes.filter(node => StyleSheet.flatten(node.props['style'])?.textDecorationLine);
    expect(struck).toEqual([]);
  });
});

describe('the day it ends', () => {
  it('late on 31 January local it still runs', async () => {
    await openAt(new Date(2027, 0, 31, 23, 30, 0));
    expect(screen.getByText(withRegular('$24.99', '$19.99'))).toBeTruthy();
  });

  it('from 1 February local there is no note, and the price is still only the store’s', async () => {
    await openAt(new Date(2027, 1, 1, 0, 0, 0));
    expect(screen.getByText('$19.99 a year')).toBeTruthy();
    expect(screen.queryByText(/^Launch price/)).toBeNull();
  });
});

describe('the thank-you line for people who used zero before Pro', () => {
  it('shows for an install first seen on 2.x while the launch price runs', async () => {
    mockFirstSeen = '2.8.0';
    await openAt(JANUARY);
    expect(screen.getByText(THANKS)).toBeTruthy();
  });

  it.each([['3.0.0'], [null]])('does not show for an install first seen on %s', async firstSeen => {
    mockFirstSeen = firstSeen;
    await openAt(JANUARY);
    expect(screen.queryByText(THANKS)).toBeNull();
  });

  it('does not show once the launch price has ended', async () => {
    mockFirstSeen = '2.8.0';
    await openAt(new Date(2027, 1, 1, 0, 0, 0));
    expect(screen.queryByText(THANKS)).toBeNull();
  });
});
