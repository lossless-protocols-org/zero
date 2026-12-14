package com.anotherwhy.zero.billing

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.anotherwhy.zero.BuildConfig

/**
 * The one [PlayBilling] of the process, whatever happens to the React instance, and whoever asks
 * first: the billing module, or the capture build's [KeyCheckActivity]. One client for the life of
 * the process, as Google asks. Main thread only.
 */
object SharedBilling {
  private val main = Handler(Looper.getMainLooper())

  /** The instance, once made. Null until something asks for billing. */
  var current: PlayBilling? = null
    private set

  fun get(context: Context): PlayBilling =
      current
          ?: PlayBilling(GooglePlayStore(context), PurchaseVerifier(PlayCatalogue.LICENCE_KEY, context.packageName), capture()) { delayMs, run ->
                main.postDelayed(run, delayMs)
              }
              .also { current = it }

  /**
   * The capture build's logcat writer (launch items B-11, B-17), null in every other build.
   * Log.w: proguard-rules.pro strips Log.v, .d and .i from release builds. With the switch off
   * R8 drops this branch, the tag and the call.
   */
  private fun capture(): ((String) -> Unit)? =
      if (BuildConfig.LOG_PURCHASE_SAMPLE) { line -> Log.w(PurchaseSample.TAG, line) } else null
}
