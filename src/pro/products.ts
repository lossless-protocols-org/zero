/**
 * What zero sells (handbook/blueprint/ZERO_3.0_DECISIONS.md §2): a monthly and
 * a yearly subscription on each store, and nothing else (pricing change
 * 2026-12-13: no one-time purchase). The identifiers are permanent: a store
 * never lets one be reused or renamed once created. A product the stores
 * report that is not listed counts for nothing.
 */
export type ProductKind = 'subscription';

/** How often a subscription renews. */
export type ProductPeriod = 'month' | 'year';

const PERIOD_BY_PRODUCT: Readonly<Record<string, ProductPeriod>> = {
  // Google Play: the monthly subscription (base plan `monthly`, offer `trial14`).
  zero_pro: 'month',
  // App Store: the monthly subscription of the group "zero Pro".
  zero_pro_monthly: 'month',
  // Both stores: the yearly subscription (Play base plan `yearly`, offer `trial14`; same App Store group).
  zero_pro_yearly: 'year',
};

/** How often a product zero sells renews, or null for one zero does not sell. */
export const productPeriod = (productId: string): ProductPeriod | null => {
  // An own key only: 'toString' and '__proto__' are not products.
  const period = Object.hasOwn(PERIOD_BY_PRODUCT, productId) ? PERIOD_BY_PRODUCT[productId] : undefined;
  return period ?? null;
};

/** What a store product is, or null for one zero does not sell. */
export const productKind = (productId: string): ProductKind | null =>
  productPeriod(productId) === null ? null : 'subscription';
