import {formatAmountWithSymbol} from '../platform/numberFormat';
import type {StoreProduct} from './schema';

/**
 * The launch and regular yearly price by ISO currency, as exact decimal text (pricing round 3,
 * ruling 2, 2026-12-13): `launch` is what yearly is sold at until the launch price ends, `regular`
 * what it costs after. The stores return only today's price, never a future one, so the buy screen
 * reads the later price from here. Copied from the `launch_yearly` and `yearly` columns of
 * handbook/blueprint/ZERO_3.0_PRICES.csv; change the two together. Only currencies with exact
 * hand-set figures: rows the stores convert by themselves ("store conversion", "~USD …") are left
 * out, and the sheet then names no later price.
 * @internal Read outside this file only by its tests.
 */
export const YEARLY_PRICES: Readonly<Record<string, {readonly launch: string; readonly regular: string}>> = {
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
};

/**
 * "19.99" in millionths (19990000), from the digits alone so no float rounding enters. Only ever
 * given the plain decimals of YEARLY_PRICES above, which its test pins.
 */
const toMicros = (decimal: string): number => {
  const dot = decimal.indexOf('.');
  const [whole, fraction] = dot < 0 ? [decimal, ''] : [decimal.slice(0, dot), decimal.slice(dot + 1)];
  return Number(whole + fraction.padEnd(6, '0'));
};

/**
 * The regular yearly price, written the way zero writes money in that currency ("$24.99",
 * "₹899"), for a yearly product charged exactly the planned launch figure of its currency; null
 * otherwise. A currency is not a country: Apple bills about 100 countries in USD at their own
 * prices ($22.99, a hand-set $6.99 …) and euro countries may sit at €22.99, and none of those
 * buyers may read a later price that is not theirs. `locale` only for tests.
 */
export const regularYearlyPrice = (
  product: Pick<StoreProduct, 'currencyCode' | 'priceMicros'>,
  locale?: string,
): string | null => {
  const code = product.currencyCode.toUpperCase();
  const pair = YEARLY_PRICES[code];
  if (pair === undefined || product.priceMicros === null || product.priceMicros !== toMicros(pair.launch)) {
    return null;
  }
  return formatAmountWithSymbol(Number(pair.regular), code, locale);
};
