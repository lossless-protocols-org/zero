import {productPeriod, type ProductPeriod} from './products';
import type {StoreProduct} from './schema';

/**
 * Every product zero sells, on either store: the store answers with the ones it has
 * (Google Play: `zero_pro`, `zero_pro_yearly`; App Store: `zero_pro_monthly`, `zero_pro_yearly`).
 * Order not significant.
 */
export const UPGRADE_PRODUCT_IDS = ['zero_pro', 'zero_pro_yearly', 'zero_pro_monthly'] as const;

/** What the upgrade sheet offers this buyer, from what the store returned. Yearly is shown first. */
export interface UpgradeOffer {
  yearly: StoreProduct | null;
  monthly: StoreProduct | null;
}

const DAY_MS = 86_400_000;

/**
 * The day the first charge falls if the trial of `product` starts now, or null when this
 * buyer gets no trial. Worked out when the sheet is drawn, not when it was loaded: a sheet
 * left open overnight must not print yesterday's date.
 */
export const trialEndsAt = (product: StoreProduct | null, nowMs: number): number | null =>
  product?.trialDays ? nowMs + product.trialDays * DAY_MS : null;

/**
 * The product zero sells that renews every `period`, and that the store also says renews every
 * `period`: a card never names a period the store would not bill.
 */
const planOf = (products: readonly StoreProduct[], period: ProductPeriod): StoreProduct | null =>
  products.find(product => productPeriod(product.id) === period && product.period === period) ?? null;

/** Chooses what to show. Prices are the store's own text and are never computed here. */
export const upgradeOffer = (products: readonly StoreProduct[]): UpgradeOffer => ({
  yearly: planOf(products, 'year'),
  monthly: planOf(products, 'month'),
});
