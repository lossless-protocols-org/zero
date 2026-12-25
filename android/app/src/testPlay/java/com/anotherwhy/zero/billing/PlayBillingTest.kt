package com.anotherwhy.zero.billing

import android.app.Activity
import android.util.Base64
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner

/** Google Play as a script: what each call answers, and a record of what was asked of it. */
private class FakePlayStore : PlayStore {
  override var onPurchasesUpdated: ((StoreResult, List<StorePurchase>) -> Unit)? = null

  var connectResult = StoreResult.OK
  /** When set, `connect` answers only once [releaseConnect] is called. */
  var holdConnect = false
  private val held = mutableListOf<(StoreResult) -> Unit>()
  var purchaseResult = StoreResult.OK
  var owned = listOf<StorePurchase>()
  var productsResult = StoreResult.OK
  var offered = listOf<PlayProduct>()
  var launchResult = StoreResult.OK

  val calls = mutableListOf<String>()
  val acknowledged = mutableListOf<String>()

  override fun connect(done: (StoreResult) -> Unit) {
    calls += "connect"
    if (holdConnect) held += done else done(connectResult)
  }

  fun releaseConnect() {
    val waiting = held.toList()
    held.clear()
    waiting.forEach { it(connectResult) }
  }

  /** A Play Store whose billing service predates suspended subscriptions refuses a query that asks for them. */
  var knowsSuspended = true

  override fun purchases(includeSuspended: Boolean, done: (StoreResult, List<StorePurchase>) -> Unit) {
    calls += "purchases" + if (includeSuspended) " with suspended" else ""
    if (includeSuspended && !knowsSuspended) {
      return done(StoreResult(StoreResult.Code.UNAVAILABLE, StoreResult.FEATURE_NOT_SUPPORTED), emptyList())
    }
    // Without the question, a suspended subscription is simply not returned.
    done(purchaseResult, owned.filter { includeSuspended || !it.suspended })
  }

  override fun products(ids: List<String>, done: (StoreResult, List<PlayProduct>) -> Unit) {
    calls += "products $ids"
    done(productsResult, offered.filter { it.productId in ids })
  }

  override fun launch(activity: Activity, productId: String, offerToken: String?, done: (StoreResult) -> Unit) {
    calls += "launch $productId $offerToken"
    done(launchResult)
  }

  override fun launchOneTime(activity: Activity, productId: String, done: (StoreResult) -> Unit) {
    calls += "launchOneTime $productId"
    done(launchResult)
  }

  override fun acknowledge(token: String, done: (StoreResult) -> Unit) {
    acknowledged += token
    done(StoreResult.OK)
  }

  /** Play reporting how a purchase flow ended, or a change made elsewhere. */
  fun report(result: StoreResult, vararg purchases: StorePurchase) = onPurchasesUpdated?.invoke(result, purchases.toList())
}

/**
 * The rules of the Google Play side (3.0), against a scripted store: what is
 * answered, what is acknowledged, how a purchase ends. Law L3 is the first of
 * them: whatever fails, the answer is "cannot say", never "owns nothing".
 */
@RunWith(RobolectricTestRunner::class)
class PlayBillingTest {
  private val play: KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
  private val licenceKey = Base64.encodeToString(play.public.encoded, Base64.NO_WRAP)
  private val store = FakePlayStore()
  // No clock here: what a store that never answers does is PlayBillingTimeoutTest.
  private val billing = PlayBilling(store, PurchaseVerifier(licenceKey, PACKAGE)) { _, _ -> }
  private val activity: Activity = Robolectric.buildActivity(Activity::class.java).get()
  private val yearlyPlan =
      SubscriptionOffer("yearly", null, "yearly-token", listOf(OfferPhase(999_000_000, "₹999.00", "INR", "P1Y", cycleCount = 0, recurring = true)))

  private fun sign(json: String, by: KeyPair = play): String {
    val signature = Signature.getInstance("SHA1withRSA")
    signature.initSign(by.private)
    signature.update(json.toByteArray(Charsets.UTF_8))
    return Base64.encodeToString(signature.sign(), Base64.NO_WRAP)
  }

  private fun purchase(
      productId: String,
      state: String = PlayAnswer.PURCHASED,
      acknowledged: Boolean = false,
      autoRenewing: Boolean = false,
      suspended: Boolean = false,
      signedBy: KeyPair = play,
      packageName: String = PACKAGE,
  ): StorePurchase {
    val token = "token-$productId-$state"
    val json = JSONObject().put("packageName", packageName).put("productId", productId).put("purchaseToken", token).toString()
    return StorePurchase(listOf(productId), state, suspended, autoRenewing, acknowledged, token, json, sign(json, signedBy))
  }

  private fun entitlements(of: PlayBilling = billing): JSONObject {
    var answer: String? = null
    of.entitlements { answer = it }
    return JSONObject(checkNotNull(answer) { "no answer was given" })
  }

  private fun statuses(answer: JSONObject): Map<String, String> {
    val records = answer.getJSONArray("entitlements")
    return (0 until records.length()).associate { records.getJSONObject(it).let { r -> r.getString("productId") to r.getString("status") } }
  }

  private fun buy(productId: String, offerToken: String? = null, from: Activity? = activity): () -> String? {
    var outcome: String? = null
    billing.purchase(from, productId, offerToken) { outcome = it }
    return { outcome }
  }

  // MARK: what is owned

  @Test
  fun `the answer holds every subscription the query returned, and asks only for subscriptions`() {
    store.owned = listOf(purchase(SUBSCRIPTION, autoRenewing = true, acknowledged = true), purchase(YEARLY, acknowledged = true))
    val answer = entitlements()
    assertEquals("known", answer.getString("kind"))
    // Both reported, as Play holds them: which one grants is src/pro/entitlement.ts's to decide.
    assertEquals(mapOf(SUBSCRIPTION to "active", YEARLY to "active"), statuses(answer))
    assertEquals(listOf("connect", "purchases with suspended"), store.calls)
  }

  @Test
  fun `a Play Store too old to report suspended subscriptions is asked again without them`() {
    // Left as "cannot say", a buyer on such a phone would pay and never get Pro.
    store.knowsSuspended = false
    store.owned =
        listOf(
            purchase(SUBSCRIPTION, autoRenewing = true, acknowledged = true),
            purchase(YEARLY, suspended = true, acknowledged = true),
        )
    val answer = entitlements()
    assertEquals("known", answer.getString("kind"))
    // The suspended one is not returned at all: no record, which also means no access.
    assertEquals(1, answer.getJSONArray("entitlements").length())
    assertEquals(mapOf(SUBSCRIPTION to "active"), statuses(answer))
    assertEquals(listOf("connect", "purchases with suspended", "purchases"), store.calls)
  }

  @Test
  fun `a suspended subscription reads as on hold where Play can say`() {
    store.owned = listOf(purchase(YEARLY, suspended = true, autoRenewing = true, acknowledged = true))
    assertEquals(mapOf(YEARLY to "onHold"), statuses(entitlements()))
  }

  @Test
  fun `a subscription still clearing reads as pending, never as active`() {
    store.owned = listOf(purchase(YEARLY, state = PlayAnswer.PENDING))
    assertEquals(mapOf(YEARLY to "pending"), statuses(entitlements()))
  }

  @Test
  fun `nothing returned by a store that answered is an answer`() {
    assertEquals("""{"kind":"known","entitlements":[]}""", entitlements().toString())
  }

  @Test
  fun `whatever fails, the answer is that the store cannot say`() {
    val failures =
        listOf(
            StoreResult(StoreResult.Code.UNAVAILABLE, "BILLING_UNAVAILABLE"),
            StoreResult(StoreResult.Code.ERROR, "SERVICE_DISCONNECTED"),
            StoreResult(StoreResult.Code.ERROR, "NETWORK_ERROR"),
            StoreResult(StoreResult.Code.USER_CANCELED, "USER_CANCELED"),
            StoreResult(StoreResult.Code.ALREADY_OWNED, "ITEM_ALREADY_OWNED"),
            // Refused for a reason other than the suspended-subscriptions question: asked once, not twice.
            StoreResult(StoreResult.Code.UNAVAILABLE, "ITEM_UNAVAILABLE"),
        )
    val stages: List<(FakePlayStore, StoreResult) -> Unit> =
        listOf(
            { fake, result -> fake.connectResult = result },
            { fake, result -> fake.purchaseResult = result },
        )
    for (stage in stages) {
      for (failure in failures) {
        val fake = FakePlayStore()
        fake.owned = listOf(purchase(SUBSCRIPTION, acknowledged = true))
        stage(fake, failure)
        val answer = entitlements(PlayBilling(fake, PurchaseVerifier(licenceKey, PACKAGE)) { _, _ -> })
        assertEquals("""{"kind":"unknown","reason":"${failure.name}"}""", answer.toString())
      }
    }
  }

  @Test
  fun `a build with no licence key cannot say, and asks Play nothing`() {
    val keyless = PlayBilling(store, PurchaseVerifier("", PACKAGE)) { _, _ -> }
    assertEquals("""{"kind":"unknown","reason":"noLicenceKey"}""", entitlements(keyless).toString())
    var available: Boolean? = null
    keyless.isAvailable { available = it }
    assertEquals(false, available)
    var products: String? = null
    keyless.products(listOf(YEARLY), { products = it }) { throw AssertionError(it) }
    assertEquals("[]", products)
    var outcome: String? = null
    keyless.purchase(activity, YEARLY, null) { outcome = it }
    assertEquals("unavailable", outcome)
    assertEquals(emptyList<String>(), store.calls)
  }

  @Test
  fun `a purchase Play did not sign for this app is passed on as unverified`() {
    val forger = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    store.owned = listOf(purchase(YEARLY, signedBy = forger), purchase(SUBSCRIPTION, packageName = "com.example.other"))
    val records = entitlements().getJSONArray("entitlements")
    assertEquals(2, records.length())
    for (i in 0 until records.length()) {
      assertFalse(records.getJSONObject(i).getBoolean("verified"))
    }
    assertEquals("neither is acknowledged: it was not delivered", emptyList<String>(), store.acknowledged)
  }

  @Test
  fun `a purchase of something zero does not sell, the old lifetime products included, is left out`() {
    store.owned = listOf(purchase("zero_pro_lifetime"), purchase("zero_pro_lifetime_thanks"), purchase("zero_pro_gold"))
    assertEquals("""{"kind":"known","entitlements":[]}""", entitlements().toString())
    assertEquals(emptyList<String>(), store.acknowledged)
  }

  @Test
  fun `the store is available when the key is usable and Play answers`() {
    var available: Boolean? = null
    billing.isAvailable { available = it }
    assertEquals(true, available)
    store.connectResult = StoreResult(StoreResult.Code.UNAVAILABLE, "BILLING_UNAVAILABLE")
    billing.isAvailable { available = it }
    assertEquals(false, available)
  }

  // MARK: acknowledging

  @Test
  fun `every paid, verified, unacknowledged purchase is acknowledged on every query`() {
    store.owned = listOf(purchase(SUBSCRIPTION), purchase(YEARLY))
    entitlements()
    assertEquals(listOf("token-$SUBSCRIPTION-purchased", "token-$YEARLY-purchased"), store.acknowledged)
    // Play still reports them unacknowledged (the call may have failed): tried again.
    entitlements()
    assertEquals(4, store.acknowledged.size)
  }

  @Test
  fun `never a pending one, an acknowledged one, or one of a product zero does not sell`() {
    store.owned =
        listOf(
            purchase(YEARLY, state = PlayAnswer.PENDING),
            purchase(SUBSCRIPTION, acknowledged = true),
            purchase("zero_pro_gold"),
            purchase(YEARLY, state = "unspecified"),
        )
    entitlements()
    assertEquals(emptyList<String>(), store.acknowledged)
  }

  // MARK: what is on offer

  @Test
  fun `products are asked for in one query, and only the ones zero sells`() {
    store.offered = listOf(PlayProduct(YEARLY, offers = listOf(yearlyPlan)))
    var json: String? = null
    billing.products(listOf(YEARLY, "zero_pro_gold", "zero_pro_lifetime", SUBSCRIPTION), { json = it }) { throw AssertionError(it) }
    assertEquals(listOf("connect", "products [$YEARLY, $SUBSCRIPTION]"), store.calls)
    val products = JSONArray(json)
    assertEquals(1, products.length())
    assertEquals(YEARLY, products.getJSONObject(0).getString("id"))
    assertEquals("year", products.getJSONObject(0).getString("period"))
  }

  @Test
  fun `nothing zero sells asked for asks nothing`() {
    var json: String? = null
    billing.products(listOf("zero_pro_gold", "zero_pro_lifetime"), { json = it }) { throw AssertionError(it) }
    assertEquals("[]", json)
    assertEquals(emptyList<String>(), store.calls)
  }

  @Test
  fun `a failed product query is reported as failed, not as nothing on offer`() {
    var failure: String? = null
    store.productsResult = StoreResult(StoreResult.Code.ERROR, "SERVICE_UNAVAILABLE")
    billing.products(listOf(YEARLY), { throw AssertionError(it) }) { failure = it }
    assertEquals("SERVICE_UNAVAILABLE", failure)
    failure = null
    store.connectResult = StoreResult(StoreResult.Code.UNAVAILABLE, "BILLING_UNAVAILABLE")
    billing.products(listOf(YEARLY), { throw AssertionError(it) }) { failure = it }
    assertEquals("BILLING_UNAVAILABLE", failure)
  }

  // MARK: buying

  @Test
  fun `a paid, verified purchase ends as purchased and is acknowledged at once`() {
    val outcome = buy(YEARLY)
    assertNull("the sheet is open: no outcome yet", outcome())
    assertEquals("launch $YEARLY null", store.calls.last())
    store.report(StoreResult.OK, purchase(YEARLY))
    assertEquals("purchased", outcome())
    assertEquals(listOf("token-$YEARLY-purchased"), store.acknowledged)
  }

  @Test
  fun `the offer the app chose is the one bought, and an empty token is no token`() {
    buy(SUBSCRIPTION, "trial-token")
    assertEquals("launch $SUBSCRIPTION trial-token", store.calls.last())
    store.report(StoreResult(StoreResult.Code.USER_CANCELED, "USER_CANCELED"))
    buy(SUBSCRIPTION, "")
    assertEquals("launch $SUBSCRIPTION null", store.calls.last())
  }

  @Test
  fun `a payment still clearing ends as pending and is not acknowledged`() {
    val outcome = buy(YEARLY)
    store.report(StoreResult.OK, purchase(YEARLY, state = PlayAnswer.PENDING))
    assertEquals("pending", outcome())
    assertEquals(emptyList<String>(), store.acknowledged)
  }

  @Test
  fun `a purchase Play did not sign does not end as purchased`() {
    val forger = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    val forged = buy(YEARLY)
    store.report(StoreResult.OK, purchase(YEARLY, signedBy = forger))
    assertEquals("failed", forged())
  }

  @Test
  fun `news of another product while the sheet is open does not end it`() {
    val outcome = buy(YEARLY)
    // Another product's payment clearing, or a report with nothing in it: not this sheet's end.
    store.report(StoreResult.OK, purchase(SUBSCRIPTION))
    store.report(StoreResult.OK)
    assertNull(outcome())
    store.report(StoreResult.OK, purchase(YEARLY))
    assertEquals("purchased", outcome())
  }

  @Test
  fun `each way Play can end the sheet has its outcome`() {
    val outcomes =
        mapOf(
            StoreResult(StoreResult.Code.USER_CANCELED, "USER_CANCELED") to "cancelled",
            StoreResult(StoreResult.Code.ALREADY_OWNED, "ITEM_ALREADY_OWNED") to "alreadyOwned",
            StoreResult(StoreResult.Code.UNAVAILABLE, "ITEM_UNAVAILABLE") to "unavailable",
            StoreResult(StoreResult.Code.ERROR, "NETWORK_ERROR") to "failed",
        )
    for ((result, expected) in outcomes) {
      // Reported when the sheet closes…
      val closed = buy(YEARLY)
      store.report(result)
      assertEquals(result.name, expected, closed())
      // …or at once, when it never opened…
      store.launchResult = result
      assertEquals(result.name, expected, buy(YEARLY)())
      store.launchResult = StoreResult.OK
      // …or when Play could not be reached at all.
      store.connectResult = result
      assertEquals(result.name, expected, buy(YEARLY)())
      store.connectResult = StoreResult.OK
    }
  }

  @Test
  fun `a new request closes one Play never ended, so a lost sheet cannot block buying`() {
    // Play's sheet covers the app: a second request means the first sheet is gone.
    val lost = buy(YEARLY)
    assertNull(lost())
    val next = buy(SUBSCRIPTION)
    assertEquals("failed", lost())
    assertNull("the new sheet is open", next())
    // A late report about the first product is not this sheet's end.
    store.report(StoreResult.OK, purchase(YEARLY))
    assertNull(next())
    store.report(StoreResult.OK, purchase(SUBSCRIPTION))
    assertEquals("purchased", next())
  }

  @Test
  fun `only something zero sells, and only from a screen`() {
    assertEquals("unavailable", buy("zero_pro_gold")())
    assertEquals("failed", buy(YEARLY, from = null)())
    assertTrue(store.calls.none { it.startsWith("launch") })
  }

  @Test
  fun `an outcome is given once, and a later report from Play is only a change`() {
    var outcomes = 0
    var changes = 0
    billing.listen { changes++ }
    billing.purchase(activity, YEARLY, null) { outcomes++ }
    store.report(StoreResult.OK, purchase(YEARLY))
    store.report(StoreResult.OK, purchase(YEARLY))
    assertEquals(1, outcomes)
    assertEquals(2, changes)
  }

  @Test
  fun `when the module goes away an open sheet ends as failed, and one not yet opened never opens`() {
    val mine = {}
    billing.listen(mine)
    val open = buy(YEARLY)
    billing.abandon(mine)
    assertEquals("failed", open())

    store.holdConnect = true
    val connecting = buy(SUBSCRIPTION)
    billing.abandon(mine)
    assertEquals("failed", connecting())
    store.releaseConnect()
    assertTrue(store.calls.none { it.startsWith("launch $SUBSCRIPTION ") })
  }

  @Test
  fun `a module going away silences its own listener, not the one that replaced it`() {
    var old = 0
    var new = 0
    val oldListener = { old++; Unit }
    val newListener = { new++; Unit }
    billing.listen(oldListener)
    // A reload: the new module arrives before the old one is torn down.
    billing.listen(newListener)
    billing.abandon(oldListener)
    store.report(StoreResult.OK, purchase(YEARLY))
    assertEquals(0, old)
    assertEquals(1, new)
    billing.abandon(newListener)
    store.report(StoreResult.OK, purchase(YEARLY))
    assertEquals(1, new)
  }

  // MARK: outside the app

  @Test
  fun `a purchase reported with no sheet open is acknowledged and announced`() {
    var changes = 0
    billing.listen { changes++ }
    // A pending payment that cleared, or a purchase made in the Play Store.
    store.report(StoreResult.OK, purchase(YEARLY))
    assertEquals(1, changes)
    assertEquals(listOf("token-$YEARLY-purchased"), store.acknowledged)
  }

  // MARK: the capture build's hidden one-time product

  /**
   * B-11, B-17: `zero_key_check` exists in Play Console only so a capture build can make a
   * signed pending purchase for the licence-key sample. Play signs it for this app, so it
   * verifies like any purchase; it must still never be Pro, never be acknowledged, and never
   * be bought or offered through the app's own calls.
   */
  @Test
  fun `zero_key_check is never Pro, never acknowledged, and never sold, even paid and verified`() {
    val keyCheck = purchase(PurchaseSample.KEY_CHECK)
    assertTrue(PurchaseVerifier(licenceKey, PACKAGE).verified(keyCheck.originalJson, keyCheck.signature))
    store.owned = listOf(keyCheck, purchase(PurchaseSample.KEY_CHECK, state = PlayAnswer.PENDING))
    assertEquals("""{"kind":"known","entitlements":[]}""", entitlements().toString())
    // Reported outside a query, with no sheet open.
    store.report(StoreResult.OK, keyCheck)
    assertEquals(emptyList<String>(), store.acknowledged)

    store.calls.clear()
    assertEquals("unavailable", buy(PurchaseSample.KEY_CHECK)())
    var json: String? = null
    billing.products(listOf(PurchaseSample.KEY_CHECK), { json = it }) { throw AssertionError(it) }
    assertEquals("[]", json)
    var outcome: String? = null
    // Not a capture build: the key check is not there at all.
    billing.keyCheck(activity) { outcome = it }
    assertEquals("unavailable", outcome)
    assertEquals(emptyList<String>(), store.calls)
    assertFalse(PurchaseSample.KEY_CHECK in PlayCatalogue.subscriptions)
  }

  private companion object {
    const val PACKAGE = "com.anotherwhy.zero"
    const val SUBSCRIPTION = "zero_pro"
    const val YEARLY = "zero_pro_yearly"
  }
}
