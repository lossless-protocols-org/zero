package com.anotherwhy.zero.bridge

import android.content.Intent
import androidx.core.net.toUri
import com.anotherwhy.zero.billing.PlayBilling
import com.anotherwhy.zero.billing.SharedBilling
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.UiThreadUtil

/**
 * NativeBilling on Google Play (3.0, play flavour). Glue only: every call
 * hops to the main thread, where [PlayBilling] lives, and every promise is
 * settled exactly once. The foss flavour has a twin of this class that
 * answers "no store" and links no Google code.
 */
class BillingModule(context: ReactApplicationContext) : NativeBillingSpec(context) {

  private val changed: () -> Unit = { emitOnEntitlementsChanged() }

  init {
    UiThreadUtil.runOnUiThread { billing(context).listen(changed) }
  }

  private fun onMain(work: (PlayBilling) -> Unit) {
    UiThreadUtil.runOnUiThread { work(billing(reactApplicationContext)) }
  }

  override fun isAvailable(promise: Promise) = onMain { it.isAvailable(promise::resolve) }

  override fun getProducts(ids: ReadableArray, promise: Promise) = onMain {
    val wanted = (0 until ids.size()).mapNotNull(ids::getString)
    it.products(wanted, promise::resolve) { reason -> promise.reject("billing", reason) }
  }

  override fun purchase(productId: String, offerToken: String, promise: Promise) = onMain {
    it.purchase(reactApplicationContext.currentActivity, productId, offerToken, promise::resolve)
  }

  override fun getEntitlements(promise: Promise) = onMain { it.entitlements(promise::resolve) }

  /** Play has no separate restore: the query already answers for the Google account on this phone. */
  override fun restore(promise: Promise) = getEntitlements(promise)

  override fun openManageSubscriptions(promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        val context = reactApplicationContext
        // The Play Store's list of the buyer's subscriptions. Not Google's deep link to one
        // subscription (`?sku=…&package=…`): zero sells two, and this call does not say which
        // one is held, so a link to one could open the plan the buyer does not have.
        val page = "https://play.google.com/store/account/subscriptions".toUri()
        val intent = Intent(Intent.ACTION_VIEW, page).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        (context.currentActivity ?: context).startActivity(intent)
        promise.resolve(null)
      } catch (error: RuntimeException) {
        // No app on the phone can open the link.
        promise.reject("billing", error)
      }
    }
  }

  override fun invalidate() {
    UiThreadUtil.runOnUiThread { shared?.abandon(changed) }
    super.invalidate()
  }

  companion object {
    private fun billing(context: ReactApplicationContext): PlayBilling = SharedBilling.get(context)

    private val shared: PlayBilling?
      get() = SharedBilling.current
  }
}
