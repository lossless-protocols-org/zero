/**
 * The product catalogue (plan §4, pricing change 2026-12-13): the subscription
 * identifiers created in the two store consoles, and nothing else, count as
 * zero's products. zero sells no one-time purchase.
 */
import {productKind, productPeriod} from '../../../src/pro/products';

it.each([
  ['zero_pro', 'month'],
  ['zero_pro_monthly', 'month'],
  ['zero_pro_yearly', 'year'],
] as const)('sells %s, a subscription that renews every %s', (productId, period) => {
  expect(productKind(productId)).toBe('subscription');
  expect(productPeriod(productId)).toBe(period);
});

it.each([
  '',
  'zero',
  'zero_pro_lifetime',
  'zero_pro_lifetime_thanks',
  'zero_pro_annual',
  'ZERO_PRO',
  'constructor',
  'toString',
  '__proto__',
  'hasOwnProperty',
])('does not sell "%s"', productId => {
  expect(productKind(productId)).toBeNull();
  expect(productPeriod(productId)).toBeNull();
});
