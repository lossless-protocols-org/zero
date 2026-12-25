package com.anotherwhy.zero.billing

/** One subscription's base plan: its id in Play Console, the period Play bills it over, and how the app names that period. */
data class PlayPlan(val basePlanId: String, val billingPeriod: String, val period: String)

/**
 * What zero sells on Google Play (3.0; handbook/blueprint/ZERO_3.0_DECISIONS.md
 * §2, src/pro/products.ts): two subscriptions, each with one base plan and the
 * same free-trial offer. Nothing is sold once. The identifiers are permanent:
 * Play never lets one be reused once created.
 */
object PlayCatalogue {
  const val MONTHLY = "zero_pro"
  const val YEARLY = "zero_pro_yearly"
  const val TRIAL_OFFER = "trial14"

  /** Each subscription's one base plan. ISO 8601 periods, as Play gives them; "month" and "year" as src/pro/schema.ts reads them. */
  val plans = mapOf(MONTHLY to PlayPlan("monthly", "P1M", "month"), YEARLY to PlayPlan("yearly", "P1Y", "year"))

  val subscriptions = listOf(MONTHLY, YEARLY)

  /**
   * The app's licence key from Play Console (Monetisation setup → Licensing):
   * a Base64 RSA public key, public by nature, with which every purchase's
   * signature is checked on the device. Empty until the owner has the Play
   * listing set up for billing; while it is empty this build cannot tell a
   * real purchase from a forged one, so it sells nothing and reports no
   * purchase as owned (PlayBilling).
   *
   * What the gate refuses (audit 2026-11-29 M6, launch items B-11, B-17 and C-08;
   * PurchaseVerifierTest and scripts/check-licence-key.mjs):
   * - a key that is set with no sample beside it, or one that does not verify
   *   the sample in src/testPlay/resources/play-licence-sample.json;
   * - a sample that is not a purchase of [MONTHLY], [YEARLY] or the capture
   *   build's hidden one-time [PurchaseSample.KEY_CHECK] for this app
   *   captured while it was still pending (purchaseState 4; B-17). The
   *   repository is public and the app accepts whatever Play signed for it, so
   *   a committed paid sample could be replayed to unlock the stock build; a
   *   pending one unlocks nothing ([PlayAnswer]) and proves the key just as well;
   * - an empty key, but only in a release of 3.x (`--release`, passed by
   *   scripts/release.sh alone). Everywhere else an empty key passes.
   */
  const val LICENCE_KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEApk6kkOtUZ5erp/t9yril+vmizl9p0Lbs0Fp4uC1JP/WRRGM3SbCYGn1LEWd7Va2Q+N2rUu1g5pr4Tb7rpBojG5LUMaolHZPcPoLpR+QAh6yBbljrkVZE9Po15/jTZR9tLTsr3f+RYCkdKpVcPGplrGCg7XPTxrC65Y/JBx/Lxqvf1okia5CEb6XN43NyyhdCcE+udK8nw8iTPMYwf5XMX+JJJxjydeHq+f6WEe01BB+7rfJjlX/3OWViZIoCLhy2MjyK9upTgVQHC9NmkWrK76R41uLJXsuAGaetRhTJUN08sOKhUGRVvlRYLgM8P7PaVR2eAp6RwfKUgCSA57mxvQIDAQAB"
}
