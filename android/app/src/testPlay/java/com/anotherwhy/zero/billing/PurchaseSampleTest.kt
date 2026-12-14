package com.anotherwhy.zero.billing

import android.app.Activity
import android.content.ComponentName
import android.content.pm.PackageManager
import android.util.Base64
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import com.anotherwhy.zero.BuildConfig
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/** Google Play as a script, for the capture build's rules only (PlayBillingTest has the full one). */
private class CaptureStore : PlayStore {
  override var onPurchasesUpdated: ((StoreResult, List<StorePurchase>) -> Unit)? = null
  var offered = listOf<PlayProduct>()
  var connectResult = StoreResult.OK
  var launchResult = StoreResult.OK
  var owned = listOf<StorePurchase>()
  val calls = mutableListOf<String>()
  val acknowledged = mutableListOf<String>()

  override fun connect(done: (StoreResult) -> Unit) {
    calls += "connect"
    done(connectResult)
  }

  override fun purchases(includeSuspended: Boolean, done: (StoreResult, List<StorePurchase>) -> Unit) {
    calls += "purchases"
    done(StoreResult.OK, owned)
  }

  override fun products(ids: List<String>, done: (StoreResult, List<PlayProduct>) -> Unit) {
    calls += "products $ids"
    done(StoreResult.OK, offered.filter { it.productId in ids })
  }

  override fun launch(activity: Activity, productId: String, offerToken: String?, done: (StoreResult) -> Unit) {
    calls += "launch $productId $offerToken"
    done(StoreResult.OK)
  }

  override fun launchOneTime(activity: Activity, productId: String, done: (StoreResult) -> Unit) {
    calls += "launchOneTime $productId"
    done(launchResult)
  }

  override fun acknowledge(token: String, done: (StoreResult) -> Unit) {
    acknowledged += token
    done(StoreResult.OK)
  }

  fun report(vararg purchases: StorePurchase) = onPurchasesUpdated?.invoke(StoreResult.OK, purchases.toList())

  fun reportFailure(result: StoreResult) = onPurchasesUpdated?.invoke(result, emptyList())
}

/**
 * Launch items B-11, B-17: the capture build (gradle -PzeroCapturePurchaseSample, never a
 * release) writes each purchase Play reports to logcat, so a licence tester's pending purchase
 * can be copied into play-licence-sample.json. It can open Play's sheet without a licence key
 * (the key cannot be set before the sample exists), and still grants and acknowledges nothing.
 */
@RunWith(RobolectricTestRunner::class)
class PurchaseSampleTest {
  private val store = CaptureStore()
  private val lines = mutableListOf<String>()
  private val activity: Activity = Robolectric.buildActivity(Activity::class.java).get()
  private val monthly =
      PlayProduct(
          PlayCatalogue.MONTHLY,
          listOf(SubscriptionOffer("monthly", null, "monthly-token", listOf(OfferPhase(2_990_000, "$2.99", "USD", "P1M", 0, true)))))

  /** Play's JSON as it signs it: a pending purchase carries purchaseState 4. */
  private fun purchase(state: String, rawState: Int, token: String = "token-$state"): StorePurchase {
    val json =
        """{"orderId":"GPA.1","packageName":"com.anotherwhy.zero","productId":"zero_pro","purchaseTime":1,"purchaseState":$rawState,"purchaseToken":"$token","quantity":1,"autoRenewing":true,"acknowledged":false}"""
    return StorePurchase(listOf(PlayCatalogue.MONTHLY), state, false, true, false, token, json, "c2lnbmF0dXJlL3dpdGgrc2xhc2g9PQ==")
  }

  @Test
  fun `the capture switch is off in every build gradle was not asked for it on its command line`() {
    assertFalse(BuildConfig.LOG_PURCHASE_SAMPLE)
  }

  @Test
  fun `a line carries the signed JSON and the signature exactly, with Play's raw purchaseState beside them`() {
    val pending = purchase(PlayAnswer.PENDING, 4)
    val line = PurchaseSample.line(pending)
    val parsed = JSONObject(line)
    assertEquals(pending.originalJson, parsed.getString("originalJson"))
    assertEquals(pending.signature, parsed.getString("signature"))
    assertEquals(4, parsed.getInt("purchaseState"))
    // B-11's proof greps the committed file for this, so the line is the file as it stands.
    assertTrue(line, line.contains("\"purchaseState\":4"))
    assertFalse(line, line.contains("\n"))
  }

  @Test
  fun `a purchase whose JSON cannot be read is still written, with no state`() {
    val odd = purchase(PlayAnswer.PENDING, 4).copy(originalJson = "not json")
    val parsed = JSONObject(PurchaseSample.line(odd))
    assertEquals("not json", parsed.getString("originalJson"))
    assertTrue(parsed.isNull("purchaseState"))
  }

  @Test
  fun `without a licence key a capture build offers the plans and opens Play's sheet`() {
    val billing = PlayBilling(store, PurchaseVerifier("", PACKAGE), capture = lines::add) { _, _ -> }
    store.offered = listOf(monthly)
    var available: Boolean? = null
    billing.isAvailable { available = it }
    assertEquals(true, available)
    var products: String? = null
    billing.products(listOf(PlayCatalogue.MONTHLY), { products = it }) { throw AssertionError(it) }
    assertEquals(PlayCatalogue.MONTHLY, org.json.JSONArray(products).getJSONObject(0).getString("id"))
    var outcome: String? = null
    billing.purchase(activity, PlayCatalogue.MONTHLY, "monthly-token") { outcome = it }
    assertTrue(store.calls.toString(), "launch zero_pro monthly-token" in store.calls)
    val pending = purchase(PlayAnswer.PENDING, 4)
    store.report(pending)
    assertEquals("pending", outcome)
    assertEquals(listOf(PurchaseSample.line(pending)), lines)
    assertEquals(emptyList<String>(), store.acknowledged)
  }

  @Test
  fun `a capture build grants nothing and acknowledges nothing, even once the payment clears`() {
    val billing = PlayBilling(store, PurchaseVerifier("", PACKAGE), capture = lines::add) { _, _ -> }
    var outcome: String? = null
    billing.purchase(activity, PlayCatalogue.MONTHLY, "monthly-token") { outcome = it }
    val paid = purchase(PlayAnswer.PURCHASED, 0, token = "paid")
    store.report(paid)
    assertEquals("failed", outcome)
    assertEquals(emptyList<String>(), store.acknowledged)
    assertEquals(1, lines.size)
    store.calls.clear()
    var answer: String? = null
    billing.entitlements { answer = it }
    assertEquals("""{"kind":"unknown","reason":"noLicenceKey"}""", answer)
    assertEquals(emptyList<String>(), store.calls)
  }

  @Test
  fun `without the capture switch nothing is written and a keyless build still sells nothing`() {
    val billing = PlayBilling(store, PurchaseVerifier("", PACKAGE)) { _, _ -> }
    var outcome: String? = null
    billing.purchase(activity, PlayCatalogue.MONTHLY, "monthly-token") { outcome = it }
    assertEquals("unavailable", outcome)
    store.report(purchase(PlayAnswer.PENDING, 4))
    assertEquals(emptyList<String>(), lines)
    assertEquals(emptyList<String>(), store.calls)
  }

  // MARK: the key check (zero_key_check, a hidden one-time product; CAPTURE.md §7)

  /** Play's signed JSON for a one-time purchase of zero_key_check. */
  private fun keyCheck(state: String, rawState: Int, token: String = "key-check-$state", signedBy: KeyPair? = null): StorePurchase {
    val json =
        """{"orderId":"GPA.2","packageName":"com.anotherwhy.zero","productId":"zero_key_check","purchaseTime":1,"purchaseState":$rawState,"purchaseToken":"$token","quantity":1,"acknowledged":false}"""
    val signature = signedBy?.let { sign(json, it) } ?: "c2lnbmF0dXJl"
    return StorePurchase(listOf(PurchaseSample.KEY_CHECK), state, false, false, false, token, json, signature)
  }

  private fun sign(json: String, by: KeyPair): String {
    val signature = Signature.getInstance("SHA1withRSA")
    signature.initSign(by.private)
    signature.update(json.toByteArray(Charsets.UTF_8))
    return Base64.encodeToString(signature.sign(), Base64.NO_WRAP)
  }

  private fun checkKey(billing: PlayBilling, from: Activity? = activity): () -> String? {
    var outcome: String? = null
    billing.keyCheck(from) { outcome = it }
    return { outcome }
  }

  @Test
  fun `outside a capture build the key check asks Play nothing and writes nothing, with or without a key`() {
    val play = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    val keyed = Base64.encodeToString(play.public.encoded, Base64.NO_WRAP)
    for (key in listOf("", keyed)) {
      val outcome = checkKey(PlayBilling(store, PurchaseVerifier(key, PACKAGE)) { _, _ -> })
      assertEquals("unavailable", outcome())
    }
    assertEquals(emptyList<String>(), store.calls)
    assertEquals(emptyList<String>(), lines)
  }

  @Test
  fun `a capture build opens Play's sheet for zero_key_check and writes the pending purchase once`() {
    val billing = PlayBilling(store, PurchaseVerifier("", PACKAGE), capture = lines::add) { _, _ -> }
    val outcome = checkKey(billing)
    assertEquals(listOf("connect", "launchOneTime zero_key_check"), store.calls)
    assertEquals(null, outcome())
    val pending = keyCheck(PlayAnswer.PENDING, 4)
    store.report(pending)
    assertEquals("pending", outcome())
    assertEquals(listOf(PurchaseSample.line(pending)), lines)
    assertTrue(lines.single(), lines.single().contains("\"purchaseState\":4"))
    assertTrue(lines.single(), lines.single().contains("zero_key_check"))
    assertEquals(emptyList<String>(), store.acknowledged)
  }

  @Test
  fun `a key check that clears, even verified with a key, is not Pro and is never acknowledged`() {
    val play = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    val keyed = PurchaseVerifier(Base64.encodeToString(play.public.encoded, Base64.NO_WRAP), PACKAGE)
    for (verifier in listOf(PurchaseVerifier("", PACKAGE), keyed)) {
      store.acknowledged.clear()
      val billing = PlayBilling(store, verifier, capture = lines::add) { _, _ -> }
      val outcome = checkKey(billing)
      val paid = keyCheck(PlayAnswer.PURCHASED, 0, signedBy = play)
      store.report(paid)
      assertEquals("cleared", outcome())
      assertEquals(emptyList<String>(), store.acknowledged)
      store.owned = listOf(paid)
      var answer: String? = null
      billing.entitlements { answer = it }
      val expected = if (verifier.canVerify) """{"kind":"known","entitlements":[]}""" else """{"kind":"unknown","reason":"noLicenceKey"}"""
      assertEquals(expected, answer)
      assertEquals(emptyList<String>(), store.acknowledged)
      store.owned = emptyList()
    }
  }

  @Test
  fun `each way the key check can end says Play's own name for it`() {
    val billing = PlayBilling(store, PurchaseVerifier("", PACKAGE), capture = lines::add) { _, _ -> }
    store.launchResult = StoreResult(StoreResult.Code.UNAVAILABLE, "ITEM_UNAVAILABLE")
    assertEquals("unavailable (ITEM_UNAVAILABLE)", checkKey(billing)())
    store.launchResult = StoreResult.OK
    val cancelled = checkKey(billing)
    store.reportFailure(StoreResult(StoreResult.Code.USER_CANCELED, "USER_CANCELED"))
    assertEquals("cancelled (USER_CANCELED)", cancelled())
    val owned = checkKey(billing)
    store.reportFailure(StoreResult(StoreResult.Code.ALREADY_OWNED, "ITEM_ALREADY_OWNED"))
    assertEquals("alreadyOwned (ITEM_ALREADY_OWNED)", owned())
    store.connectResult = StoreResult(StoreResult.Code.UNAVAILABLE, "BILLING_UNAVAILABLE")
    assertEquals("unavailable (BILLING_UNAVAILABLE)", checkKey(billing)())
    assertEquals("failed (no activity)", checkKey(billing, from = null)())
    assertEquals(emptyList<String>(), lines)
  }

  @Test
  fun `news of a subscription does not end the key check, and a new request closes the old one`() {
    val billing = PlayBilling(store, PurchaseVerifier("", PACKAGE), capture = lines::add) { _, _ -> }
    val first = checkKey(billing)
    store.report(purchase(PlayAnswer.PENDING, 4))
    assertEquals(null, first())
    val second = checkKey(billing)
    assertEquals("failed (closed by a new request)", first())
    store.report(keyCheck(PlayAnswer.PENDING, 4))
    assertEquals("pending", second())
  }

  @Test
  fun `the key check activity is declared disabled and finishes at once outside a capture build`() {
    val context = RuntimeEnvironment.getApplication()
    val info =
        context.packageManager.getActivityInfo(
            ComponentName(context, KeyCheckActivity::class.java), PackageManager.MATCH_DISABLED_COMPONENTS)
    assertFalse("enabled only by -PzeroCapturePurchaseSample", info.enabled)
    val started = Robolectric.buildActivity(KeyCheckActivity::class.java).create().get()
    assertTrue(started.isFinishing)
    assertEquals(null, SharedBilling.current)
  }

  private companion object {
    const val PACKAGE = "com.anotherwhy.zero"
  }
}
