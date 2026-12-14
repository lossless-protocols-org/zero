package com.anotherwhy.zero.billing

import android.app.Activity
import android.util.Base64
import java.security.KeyPairGenerator
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * B-07: a question Play never answers ends by itself. The app asks the store
 * one question at a time (src/pro/entitlementStore.ts), so a query whose
 * callback never comes would stop every later refresh and every "Restore
 * purchases" until the app is restarted. The clock here is a list: a test
 * runs what was scheduled when it wants the time to have passed.
 */
@RunWith(RobolectricTestRunner::class)
class PlayBillingTimeoutTest {
  /** A Play Store that connects, and then answers a query only when the test says so. */
  private class SlowPlayStore : PlayStore {
    override var onPurchasesUpdated: ((StoreResult, List<StorePurchase>) -> Unit)? = null
    val purchaseQueries = mutableListOf<(StoreResult, List<StorePurchase>) -> Unit>()
    val productQueries = mutableListOf<(StoreResult, List<PlayProduct>) -> Unit>()
    var connects = true
    val connectsWaiting = mutableListOf<(StoreResult) -> Unit>()

    override fun connect(done: (StoreResult) -> Unit) {
      if (connects) done(StoreResult.OK) else connectsWaiting += done
    }

    override fun purchases(includeSuspended: Boolean, done: (StoreResult, List<StorePurchase>) -> Unit) {
      purchaseQueries += done
    }

    override fun products(ids: List<String>, done: (StoreResult, List<PlayProduct>) -> Unit) {
      productQueries += done
    }

    override fun launch(activity: Activity, productId: String, offerToken: String?, done: (StoreResult) -> Unit) = Unit

    override fun launchOneTime(activity: Activity, productId: String, done: (StoreResult) -> Unit) = Unit

    override fun acknowledge(token: String, done: (StoreResult) -> Unit) = Unit
  }

  private val licenceKey =
      Base64.encodeToString(KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair().public.encoded, Base64.NO_WRAP)
  private val store = SlowPlayStore()
  private val scheduled = mutableListOf<Pair<Long, () -> Unit>>()
  private val billing = PlayBilling(store, PurchaseVerifier(licenceKey, "com.anotherwhy.zero")) { delayMs, run -> scheduled += delayMs to run }

  private fun timePasses() = scheduled.toList().also { scheduled.clear() }.forEach { (_, run) -> run() }

  private fun reason(answer: String) = JSONObject(answer).let { it.getString("kind") + ":" + it.optString("reason") }

  @Test
  fun `a purchase query Play never answers ends as cannot say, once`() {
    val answers = mutableListOf<String>()
    billing.entitlements(answers::add)
    assertEquals(1, store.purchaseQueries.size)
    assertEquals(emptyList<String>(), answers)
    assertEquals(listOf(PlayBilling.ANSWER_TIMEOUT_MS), scheduled.map { it.first })

    timePasses()
    assertEquals(listOf("unknown:timeout"), answers.map(::reason))

    // Play answers after all: the question was closed, so this is not a second answer, and
    // above all not "owns nothing" arriving late.
    store.purchaseQueries.single()(StoreResult.OK, emptyList())
    store.purchaseQueries.drop(1).forEach { it(StoreResult.OK, emptyList()) }
    assertEquals(listOf("unknown:timeout"), answers.map(::reason))
  }

  @Test
  fun `the second query, asked of a Play Store too old for the first, going silent ends the same way`() {
    val answers = mutableListOf<String>()
    billing.entitlements(answers::add)
    store.purchaseQueries.single()(StoreResult(StoreResult.Code.UNAVAILABLE, StoreResult.FEATURE_NOT_SUPPORTED), emptyList())
    assertEquals(2, store.purchaseQueries.size)
    assertEquals(emptyList<String>(), answers)
    timePasses()
    assertEquals(listOf("unknown:timeout"), answers.map(::reason))
  }

  @Test
  fun `a connection that never completes ends the same way`() {
    store.connects = false
    val answers = mutableListOf<String>()
    billing.entitlements(answers::add)
    timePasses()
    assertEquals(listOf("unknown:timeout"), answers.map(::reason))
    store.connectsWaiting.single()(StoreResult.OK)
    assertEquals(1, answers.size)
  }

  @Test
  fun `an answer in time is the answer, and the clock running out afterwards adds nothing`() {
    val answers = mutableListOf<String>()
    billing.entitlements(answers::add)
    store.purchaseQueries.single()(StoreResult.OK, emptyList())
    assertEquals(listOf("known:"), answers.map(::reason))
    timePasses()
    assertEquals(listOf("known:"), answers.map(::reason))
  }

  @Test
  fun `the next question is asked afresh after one timed out`() {
    val answers = mutableListOf<String>()
    billing.entitlements(answers::add)
    timePasses()
    billing.entitlements(answers::add)
    store.purchaseQueries[1](StoreResult.OK, emptyList())
    assertEquals(listOf("unknown:timeout", "known:"), answers.map(::reason))
  }

  @Test
  fun `a product query Play never answers fails with the reason, once, so the sheet can offer to ask again`() {
    val offered = mutableListOf<String>()
    val failures = mutableListOf<String>()
    billing.products(listOf("zero_pro", "zero_pro_yearly"), offered::add, failures::add)
    assertEquals(1, store.productQueries.size)
    timePasses()
    assertEquals(listOf("timeout"), failures)
    store.productQueries.single()(StoreResult.OK, emptyList())
    store.productQueries.drop(1).forEach { it(StoreResult.OK, emptyList()) }
    assertEquals(listOf("timeout"), failures)
    assertEquals(emptyList<String>(), offered)
  }
}
