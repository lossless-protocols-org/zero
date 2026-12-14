/**
 * The regular yearly price (pricing round 3, ruling 2, 2026-12-13): the price yearly goes to
 * once the launch price ends. The stores cannot return a future price, so the app keeps the
 * hand-set pairs of handbook/blueprint/ZERO_3.0_PRICES.csv (`launch_yearly` → `yearly`) by
 * currency. Rows the stores convert by themselves ("store conversion", "~USD …") are left out.
 *
 * A currency is not a country: Apple bills about 100 countries in USD at different prices
 * ($19.99, $22.99, hand-set $6.99 …) and euro countries may sit at €22.99. So the regular price
 * is named only when the store's own number is exactly the planned launch figure for its
 * currency; a buyer paying $6.99 must never read "From 1 Feb it's $24.99".
 */
import {YEARLY_PRICES, regularYearlyPrice} from '../../../src/pro/regularPrice';

/** The planned launch figure of each currency, in millionths, written out by hand (no float maths). */
const LAUNCH_MICROS: Readonly<Record<string, number>> = {
  USD: 19_990_000,
  EUR: 19_990_000,
  GBP: 15_990_000,
  CAD: 25_990_000,
  AUD: 28_990_000,
  AED: 69_990_000,
  JPY: 2_900_000_000,
  MXN: 239_000_000,
  MYR: 54_900_000,
  THB: 439_000_000,
  PHP: 599_000_000,
  INR: 699_000_000,
  IDR: 189_000_000_000,
  BRL: 62_900_000,
  VND: 249_000_000_000,
  PKR: 1_999_000_000,
  NGN: 10_000_000_000,
  EGP: 319_990_000,
};

const yearly = (currencyCode: string, priceMicros: number | null) => ({currencyCode, priceMicros});

it('holds exactly the hand-set launch and regular yearly pairs of ZERO_3.0_PRICES.csv', () => {
  expect(YEARLY_PRICES).toEqual({
    USD: {launch: '19.99', regular: '24.99'},
    EUR: {launch: '19.99', regular: '24.99'},
    GBP: {launch: '15.99', regular: '19.99'},
    CAD: {launch: '25.99', regular: '32.99'},
    AUD: {launch: '28.99', regular: '36.99'},
    AED: {launch: '69.99', regular: '89.99'},
    JPY: {launch: '2900', regular: '3700'},
    MXN: {launch: '239', regular: '299'},
    MYR: {launch: '54.90', regular: '69.90'},
    THB: {launch: '439', regular: '549'},
    PHP: {launch: '599', regular: '799'},
    INR: {launch: '699', regular: '899'},
    IDR: {launch: '189000', regular: '239000'},
    BRL: {launch: '62.90', regular: '79.90'},
    VND: {launch: '249000', regular: '319000'},
    PKR: {launch: '1999', regular: '2499'},
    NGN: {launch: '10000', regular: '12500'},
    EGP: {launch: '319.99', regular: '399.99'},
  });
});

describe('regularYearlyPrice', () => {
  it('names the regular price where the store charges the planned launch figure', () => {
    expect(regularYearlyPrice(yearly('USD', 19_990_000), 'en-US')).toBe('$24.99');
    expect(regularYearlyPrice(yearly('INR', 699_000_000), 'en-US')).toBe('₹899');
    expect(regularYearlyPrice(yearly('PHP', 599_000_000), 'en-US')).toBe('₱799');
    expect(regularYearlyPrice(yearly('JPY', 2_900_000_000), 'en-US')).toBe('¥3,700');
  });

  it('matches every currency at exactly its launch figure, and not one millionth off', () => {
    expect(Object.keys(LAUNCH_MICROS).sort()).toEqual(Object.keys(YEARLY_PRICES).sort());
    for (const [code, micros] of Object.entries(LAUNCH_MICROS)) {
      expect(regularYearlyPrice(yearly(code, micros), 'en-US')).toMatch(/\d/);
      expect(regularYearlyPrice(yearly(code, micros + 1), 'en-US')).toBeNull();
      expect(regularYearlyPrice(yearly(code, micros - 1), 'en-US')).toBeNull();
    }
  });

  it('names nothing where the same currency is charged another price', () => {
    // USD countries Apple prices on their own tier, or a hand-set low price (Kenya at $6.99).
    for (const micros of [22_990_000, 8_990_000, 6_990_000, 5_990_000, 24_990_000]) {
      expect(regularYearlyPrice(yearly('USD', micros), 'en-US')).toBeNull();
    }
    expect(regularYearlyPrice(yearly('EUR', 22_990_000), 'en-US')).toBeNull();
  });

  it('names nothing without a numeric price', () => {
    expect(regularYearlyPrice(yearly('USD', null), 'en-US')).toBeNull();
  });

  it('reads the store’s currency code in any case', () => {
    expect(regularYearlyPrice(yearly('usd', 19_990_000), 'en-US')).toBe('$24.99');
  });

  it('is null for a currency without a hand-set pair', () => {
    expect(regularYearlyPrice(yearly('CHF', 19_990_000), 'en-US')).toBeNull();
    expect(regularYearlyPrice(yearly('PLN', 19_990_000))).toBeNull();
    expect(regularYearlyPrice(yearly('', 19_990_000))).toBeNull();
  });
});
