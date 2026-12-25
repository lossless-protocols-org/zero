package com.anotherwhy.zero.billing

import org.json.JSONObject

/**
 * The purchase-sample capture build (launch items B-11, B-17). Only a Play
 * build made with `gradle -PzeroCapturePurchaseSample` on gradle's own command
 * line has `BuildConfig.LOG_PURCHASE_SAMPLE` set; scripts/release.sh refuses
 * that switch. Such a build writes each purchase Play reports to logcat under
 * [TAG], one line each, so a licence tester's purchase captured while it is
 * still pending can be saved as src/testPlay/resources/play-licence-sample.json.
 * Never in a store release: it is the only place zero logs a purchase.
 */
object PurchaseSample {
  /** The logcat tag: `adb logcat -v raw -s ZeroPurchaseSample`. */
  const val TAG = "ZeroPurchaseSample"

  /**
   * The key check's own logcat tag (how [KeyCheckActivity] started and ended), kept apart from
   * [TAG] so the sample log holds purchase lines only.
   */
  const val STATUS_TAG = "ZeroKeyCheck"

  /**
   * A one-time product in Play Console that zero never sells, offers or grants (B-17, CAPTURE.md
   * §7). Play offers no slow test card for an auto-renewing subscription, so no pending purchase
   * of [PlayCatalogue.MONTHLY] or [PlayCatalogue.YEARLY] can be made; a pending purchase of this
   * one is signed with the same licence key and proves it as well. Only the capture build can
   * buy it ([PlayBilling.keyCheck]); it is not in [PlayCatalogue.subscriptions], so the app's
   * answer leaves it out and it is never acknowledged or consumed.
   */
  const val KEY_CHECK = "zero_key_check"

  /**
   * `{"originalJson": …, "signature": …, "purchaseState": …}` on one line: the
   * file the licence key gates read, as it stands. `purchaseState` is Play's
   * raw value from the signed JSON (4 while pending), or null if it cannot be read.
   */
  fun line(purchase: StorePurchase): String {
    val state =
        try {
          JSONObject(purchase.originalJson).opt("purchaseState")
        } catch (_: Exception) {
          // Not JSON: written as it is, with no state, so what Play sent can still be read.
          null
        }
    return JSONObject()
        .put("originalJson", purchase.originalJson)
        .put("signature", purchase.signature)
        .put("purchaseState", state ?: JSONObject.NULL)
        .toString()
  }
}
