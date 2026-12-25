package com.anotherwhy.zero.billing

import android.app.Activity
import android.os.Bundle
import android.util.Log
import com.anotherwhy.zero.BuildConfig

/**
 * The capture build's key check (B-17, CAPTURE.md §7), started only from adb:
 *
 *   adb -s <serial> shell am start -n com.anotherwhy.zero/.billing.KeyCheckActivity
 *
 * It opens Play's purchase sheet for the hidden one-time product [PurchaseSample.KEY_CHECK]; the
 * purchase Play reports is written to logcat as the licence-key sample (tag
 * [PurchaseSample.TAG]), and how the sheet ended under [PurchaseSample.STATUS_TAG]. It grants,
 * acknowledges and consumes nothing.
 *
 * Declared in src/play/AndroidManifest.xml with `android:enabled` from the same gradle switch as
 * BuildConfig.LOG_PURCHASE_SAMPLE, so in every other build Android will not start it at all; and
 * should it start anyway, it finishes before asking Play anything.
 */
class KeyCheckActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (!BuildConfig.LOG_PURCHASE_SAMPLE) return finish()
    // Not recreated on a rotation or the like (configChanges in the manifest). Restored after the
    // process was killed: nothing is waiting for Play any more, so there is nothing to show.
    if (savedInstanceState != null) return finish()
    Log.w(PurchaseSample.STATUS_TAG, "opening Play's sheet for ${PurchaseSample.KEY_CHECK}")
    SharedBilling.get(this).keyCheck(this) { outcome ->
      Log.w(PurchaseSample.STATUS_TAG, "outcome: $outcome")
      finish()
    }
  }
}
