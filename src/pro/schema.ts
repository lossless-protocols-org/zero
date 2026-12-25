import {z} from 'zod';

/**
 * The shapes that cross a boundary in src/pro, each checked where it enters:
 * what the native billing module reports (JSON over the bridge), and the one
 * thing src/pro stores (the last decided entitlement, in MMKV). Anything that
 * does not match is treated as "the store did not answer", never as "the
 * store said no" (law L3, handbook/blueprint/ZERO_3.0_ENTITLEMENT.md).
 */

/**
 * What the store says about one product the user has or had.
 * - active: a subscription that is paid up. Google Play reports a trial and a grace period as
 *   active too: its client cannot tell them apart.
 * - trial, grace: the App Store's free trial and billing grace period.
 * - onHold: a subscription whose payment failed and whose grace has run out.
 * - pending: paid for but not cleared yet (UPI, cash, Ask to Buy). Not owned yet.
 * - expired, revoked: over, or taken back by a refund.
 */
const storeStatusSchema = z.enum(['active', 'trial', 'grace', 'onHold', 'pending', 'expired', 'revoked']);
export type StoreStatus = z.infer<typeof storeStatusSchema>;

const storeRecordSchema = z.object({
  productId: z.string(),
  status: storeStatusSchema,
  /** When the paid period ends. The App Store says; Google Play's client does not (null). */
  expiresAtMs: z.number().finite().nullable(),
  /** Whether the subscription will renew, where the store says (null where it does not). */
  willRenew: z.boolean().nullable(),
  /**
   * The store vouches for this record: its signature check passed and its facts agree. A record
   * without it is unreadable: it grants nothing and ends nothing (a native side also marks so a
   * product whose facts contradict each other, rather than guess).
   */
  verified: z.boolean(),
});
export type StoreRecord = z.infer<typeof storeRecordSchema>;

const storeAnswerSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('known'), entitlements: z.array(storeRecordSchema)}),
  z.object({kind: z.literal('unknown'), reason: z.string()}),
]);
/** The store's answer: everything it knows, or the fact that it could not say. */
export type StoreAnswer = z.infer<typeof storeAnswerSchema>;

/**
 * Why a build without a store cannot say: there is nobody to ask, now or later. The foss
 * flavour's billing module answers so (android/app/src/foss BillingModule.kt), and so does
 * src/pro/billing.ts where there is no module at all.
 */
export const NO_STORE_REASON = 'noStore';

/** Whether an answer (the store's, or its summary for Diagnostics) says this build has no store. */
export const saysNoStore = (answer: {kind: 'known'} | {kind: 'unknown'; reason: string} | null): boolean =>
  answer?.kind === 'unknown' && answer.reason === NO_STORE_REASON;

const entitlementStateSchema = z.enum([
  'none',
  'pending',
  'trial',
  'subscribed',
  'grace',
  'onHold',
  'expired',
  'revoked',
]);
export type EntitlementState = z.infer<typeof entitlementStateSchema>;

const entitlementSchema = z.object({
  state: entitlementStateSchema,
  /** The product the state comes from, or the one that ended; null when there never was one. */
  productId: z.string().nullable(),
  /** When the current paid period ends, as last verified (App Store subscriptions only). */
  expiresAtMs: z.number().finite().nullable(),
  /** False once renewal is off, so Settings can say when Pro ends (App Store only). */
  willRenew: z.boolean().nullable(),
  /** When Pro last ended on this phone; null while Pro is on or was never on. One notice per value. */
  endedAtMs: z.number().finite().nullable(),
});
/**
 * What zero has decided about who is paying. Derived from store answers; a cache, never an authority.
 * A stored value with a state this build does not know (`lifetime`, sold before 2026-12-13) does
 * not read as one: the phone starts from "none" and the next store answer decides. Keys this build
 * no longer has (`alsoSubscribed`) are dropped on reading.
 */
export type Entitlement = z.infer<typeof entitlementSchema>;

const storeProductSchema = z.object({
  id: z.string(),
  /** The price as the store formats it for this buyer, tax included where the law says so. Shown as is. */
  displayPrice: z.string(),
  currencyCode: z.string(),
  /**
   * The same price as the store's own number, in millionths of the currency (Play's
   * `priceAmountMicros`; App Store `Product.price` × 1,000,000), so it compares exactly. Only used
   * to tell whether this buyer is charged the planned launch figure. Missing or unreadable reads
   * as null: the product is still offered, the sheet just names no later price.
   */
  priceMicros: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable().catch(null),
  /** How often it renews. zero sells subscriptions only: a product without a period is not offered. */
  period: z.enum(['month', 'year']),
  /** Days of free trial this buyer is eligible for; null when none. */
  trialDays: z.number().int().positive().nullable(),
  /** Google Play's token for the offer to buy, handed back to `purchase`; null on the App Store. */
  offerToken: z.string().nullable(),
});
/** A product as the store offers it to this buyer. */
export type StoreProduct = z.infer<typeof storeProductSchema>;

const purchaseOutcomeSchema = z.enum(['purchased', 'pending', 'cancelled', 'alreadyOwned', 'unavailable', 'failed']);
/** How a purchase attempt ended. `pending` is paid-but-not-cleared: Pro stays off until the store confirms. */
export type PurchaseOutcome = z.infer<typeof purchaseOutcomeSchema>;

const fromJson = <T>(schema: z.ZodType<T>, json: string | null | undefined): T | undefined => {
  if (typeof json !== 'string') {
    return undefined;
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return undefined;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

/** The answer in `json`, or "unknown" when it is not one: a garbled reply never reads as "nothing owned". */
export const parseStoreAnswer = (json: string | null | undefined): StoreAnswer =>
  fromJson(storeAnswerSchema, json) ?? {kind: 'unknown', reason: 'malformed'};

/**
 * The products in `json`; none when it is not a product list (the sheet then offers nothing to buy).
 * A product that does not read as one (no period, a period zero does not sell) is left out and
 * the rest are kept: one stray product does not empty the sheet.
 */
export const parseStoreProducts = (json: string | null | undefined): StoreProduct[] =>
  (fromJson(z.array(z.unknown()), json) ?? []).flatMap(item => {
    const parsed = storeProductSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });

/** The outcome named by `value`; `failed` for anything else. */
export const parsePurchaseOutcome = (value: string | null | undefined): PurchaseOutcome => {
  const parsed = purchaseOutcomeSchema.safeParse(value);
  return parsed.success ? parsed.data : 'failed';
};

/** The stored entitlement in `json`, or undefined when there is none or it does not read as one. */
export const parseEntitlement = (json: string | null | undefined): Entitlement | undefined =>
  fromJson(entitlementSchema, json);
