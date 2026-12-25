/**
 * What the upgrade sheet offers, from what the store returned (pricing change 2026-12-13): the
 * yearly plan and the monthly plan, nothing else. Prices are the store's text, never computed.
 */
import type {StoreProduct} from '../../../src/pro/schema';
import {trialEndsAt, upgradeOffer, UPGRADE_PRODUCT_IDS} from '../../../src/pro/upgradeOffer';
import {productKind, productPeriod} from '../../../src/pro/products';

const NOW = Date.UTC(2026, 10, 10, 12);
const DAY = 86_400_000;
const product = (id: string, more: Partial<StoreProduct> = {}): StoreProduct => ({
  id,
  displayPrice: '₹1',
  currencyCode: 'INR',
  priceMicros: null,
  period: 'month',
  trialDays: null,
  offerToken: null,
  ...more,
});
const playMonthly = product('zero_pro', {displayPrice: '₹99.00', trialDays: 14, offerToken: 'monthly-trial'});
const appleMonthly = product('zero_pro_monthly', {displayPrice: '₹99.00', trialDays: 14});
const yearly = product('zero_pro_yearly', {
  displayPrice: '₹999.00',
  period: 'year',
  trialDays: 14,
  offerToken: 'yearly',
});

it('asks the store for every product zero sells, on either store, and nothing else', () => {
  expect([...UPGRADE_PRODUCT_IDS].sort()).toEqual(['zero_pro', 'zero_pro_monthly', 'zero_pro_yearly']);
  expect(UPGRADE_PRODUCT_IDS.map(productKind)).toEqual(['subscription', 'subscription', 'subscription']);
});

it('offers the yearly and the monthly plan, whatever order the store returned them in', () => {
  for (const products of [
    [playMonthly, yearly],
    [yearly, playMonthly],
  ]) {
    expect(upgradeOffer(products)).toEqual({yearly, monthly: playMonthly});
  }
});

it('finds the monthly plan under either store’s id', () => {
  expect(upgradeOffer([appleMonthly, yearly])).toEqual({yearly, monthly: appleMonthly});
});

it('offers what the store returned when it returned only one plan', () => {
  expect(upgradeOffer([yearly])).toEqual({yearly, monthly: null});
  expect(upgradeOffer([playMonthly])).toEqual({yearly: null, monthly: playMonthly});
});

it('never offers a plan whose renewal the store describes differently from what zero sells', () => {
  // A card would say "a year" for something billed monthly, or the other way round.
  expect(
    upgradeOffer([
      {...yearly, period: 'month'},
      {...playMonthly, period: 'year'},
    ]),
  ).toEqual({
    yearly: null,
    monthly: null,
  });
});

it('offers nothing when the store returned nothing, or only things zero does not sell', () => {
  for (const products of [
    [],
    [product('zero_pro_gold')],
    [product('zero_pro_lifetime', {period: 'year'})],
    [product('zero_pro_lifetime_thanks', {period: 'year'})],
  ]) {
    expect(upgradeOffer(products)).toEqual({yearly: null, monthly: null});
  }
});

it('says when the first charge falls, from the moment it is asked, only for a buyer who gets the trial', () => {
  for (const plan of [playMonthly, yearly]) {
    expect(trialEndsAt(plan, NOW)).toBe(NOW + 14 * DAY);
    // Asked again a day later (a sheet left open overnight): a day later.
    expect(trialEndsAt(plan, NOW + DAY)).toBe(NOW + 15 * DAY);
    expect(trialEndsAt({...plan, trialDays: null}, NOW)).toBeNull();
  }
  expect(trialEndsAt(null, NOW)).toBeNull();
});

it('names each plan by the period it renews in', () => {
  expect(productPeriod(yearly.id)).toBe('year');
  expect(productPeriod(playMonthly.id)).toBe('month');
  expect(productPeriod(appleMonthly.id)).toBe('month');
});
