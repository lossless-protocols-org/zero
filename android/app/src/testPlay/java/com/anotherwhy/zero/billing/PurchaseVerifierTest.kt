package com.anotherwhy.zero.billing

import android.util.Base64
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * Purchases are checked on the phone against the app's licence key (3.0): the
 * signature Play makes is RSA over the purchase JSON with SHA-1, Base64
 * encoded. A key pair made here stands in for Play's.
 */
@RunWith(RobolectricTestRunner::class)
class PurchaseVerifierTest {
  private val play: KeyPair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
  private val licenceKey = Base64.encodeToString(play.public.encoded, Base64.NO_WRAP)
  private val verifier = PurchaseVerifier(licenceKey, "com.anotherwhy.zero")
  private val purchase =
      """{"orderId":"GPA.1","packageName":"com.anotherwhy.zero","productId":"zero_pro_yearly","purchaseState":0,"purchaseToken":"t"}"""

  private fun signed(json: String, by: KeyPair = play): String {
    val signature = Signature.getInstance("SHA1withRSA")
    signature.initSign(by.private)
    signature.update(json.toByteArray(Charsets.UTF_8))
    return Base64.encodeToString(signature.sign(), Base64.NO_WRAP)
  }

  @Test
  fun `what Play signed for this app is verified`() {
    assertTrue(verifier.canVerify)
    assertTrue(verifier.verified(purchase, signed(purchase)))
  }

  @Test
  fun `data changed after signing is not`() {
    assertFalse(verifier.verified(purchase.replace("zero_pro_yearly", "zero_pro"), signed(purchase)))
  }

  @Test
  fun `a signature made with another key is not`() {
    val forger = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    assertFalse(verifier.verified(purchase, signed(purchase, forger)))
  }

  @Test
  fun `a genuine purchase of another app is not`() {
    val other = purchase.replace("com.anotherwhy.zero", "com.example.other")
    assertFalse(verifier.verified(other, signed(other)))
    // The QA build is another app to Play: its purchases are its own.
    assertFalse(PurchaseVerifier(licenceKey, "com.anotherwhy.zero.qa").verified(purchase, signed(purchase)))
  }

  @Test
  fun `garbage is not, and does not throw`() {
    for ((json, signature) in
        listOf(purchase to "", purchase to "not base64 !!", purchase to "AAAA", "" to signed(""), "not json" to signed("not json"))) {
      assertFalse("$json / $signature", verifier.verified(json, signature))
    }
  }

  @Test
  fun `without a usable licence key nothing is verified`() {
    for (key in listOf("", "   ", "not a key", "AAAA")) {
      val keyless = PurchaseVerifier(key, "com.anotherwhy.zero")
      assertFalse(key, keyless.canVerify)
      assertFalse(key, keyless.verified(purchase, signed(purchase)))
    }
  }

  /**
   * M6 (audit 2026-11-29): the key the build ships is either empty (it sells
   * nothing) or the one that verifies a purchase Play really signed for this
   * app, committed in play-licence-sample.json. A well-formed wrong key would
   * let Play take money for a purchase that never verifies, is never
   * acknowledged and is refunded after three days. The same rule gates the
   * release scripts (scripts/check-licence-key.mjs).
   */
  @Test
  fun `the shipped licence key is empty or verifies a purchase Play signed for this app`() {
    val shipped = PurchaseVerifier(PlayCatalogue.LICENCE_KEY, "com.anotherwhy.zero")
    if (PlayCatalogue.LICENCE_KEY.isBlank()) {
      assertFalse(shipped.canVerify)
      return
    }
    val sample = licenceSample()
    assertNotNull("a licence key is set, so play-licence-sample.json must hold a signed purchase", sample)
    // Checked non-null on the line above.
    val (json, signature) = sample!!
    assertTrue("LICENCE_KEY does not verify the purchase Play signed: it is not this app's key", shipped.verified(json, signature))
    assertTrue(NOT_PENDING, unlocksNothing(json))
  }

  /**
   * B-11, B-17: the repository is public, and the app accepts any purchase
   * Play signed for this package. A committed sample of a paid subscription
   * could be replayed by a fake billing service to unlock the stock Play
   * build. One of zero's subscriptions captured while the payment was still
   * pending (`purchaseState` 4 in Play's JSON) proves the key just as well and
   * unlocks nothing: [PlayAnswer] never grants on pending (tested below).
   *
   * No sample is committed yet (the owner has no licence key until the Play
   * listing is set up), so today this checks nothing about a real sample; the
   * rule itself is tested below on made-up ones.
   */
  @Test
  fun `the committed sample, once there is one, is a payment still pending`() {
    val (json, _) = licenceSample() ?: return
    assertTrue(NOT_PENDING, unlocksNothing(json))
  }

  @Test
  fun `only a pending purchase of one of zero's subscriptions, or of the hidden key check, is accepted as the sample`() {
    fun sample(productId: String, state: Int?): String {
      val json = JSONObject().put("packageName", "com.anotherwhy.zero").put("productId", productId).put("purchaseToken", "t")
      return (if (state == null) json else json.put("purchaseState", state)).toString()
    }
    assertTrue(unlocksNothing(sample("zero_pro", 4)))
    assertTrue(unlocksNothing(sample("zero_pro_yearly", 4)))
    // CAPTURE.md §7: Play offers no slow test card for an auto-renewing subscription, so the
    // pending sample may be of zero_key_check, a one-time product zero never sells or grants.
    assertTrue(unlocksNothing(sample("zero_key_check", 4)))
    // Paid for (0), cancelled (1), a state Play adds later, or no state at all.
    for (id in listOf("zero_pro", "zero_pro_yearly", "zero_key_check")) {
      for (state in listOf(0, 1, 2, null)) assertFalse("$id state $state", unlocksNothing(sample(id, state)))
    }
    // Never something zero does not sell, the lifetime products it no longer sells included.
    for (id in listOf("zero_pro_lifetime", "zero_pro_lifetime_thanks", "zero_pro_gold")) assertFalse(id, unlocksNothing(sample(id, 4)))
    assertFalse(unlocksNothing(purchase))
    for (unreadable in listOf("", "not json", "[]", """{"purchaseState":"4","productId":"zero_pro_yearly"}""")) {
      assertFalse(unreadable, unlocksNothing(unreadable))
    }
  }

  /** Why a pending sample is safe to publish: replayed as Play's answer, it grants nothing and is never acknowledged. */
  @Test
  fun `a pending subscription, replayed as Play's answer, is reported as pending and never as active`() {
    for (id in PlayCatalogue.subscriptions) {
      val answer = PlayAnswer.answer(listOf(PurchaseFact(id, PlayAnswer.PENDING, autoRenewing = true, verified = true)))
      assertEquals(StoreAnswer.Known(listOf(StoreRecord(id, "pending", willRenew = null, verified = true))), answer)
    }
  }

  /**
   * Why a zero_key_check sample is safe to publish: Play signs it for this app, so it verifies
   * with the shipped key, but the app's answer leaves it out whatever its state. It is never
   * Pro, not even once paid for, and never acknowledged (PlayBillingTest).
   */
  @Test
  fun `the key check, replayed as Play's answer, is never an entitlement, pending or paid`() {
    val keyCheck = """{"orderId":"GPA.2","packageName":"com.anotherwhy.zero","productId":"zero_key_check","purchaseState":0,"purchaseToken":"t"}"""
    assertTrue(verifier.verified(keyCheck, signed(keyCheck)))
    for (state in listOf(PlayAnswer.PENDING, PlayAnswer.PURCHASED, "unspecified")) {
      val answer = PlayAnswer.answer(listOf(PurchaseFact(PurchaseSample.KEY_CHECK, state, autoRenewing = false, verified = true)))
      assertEquals(state, StoreAnswer.Known(emptyList()), answer)
    }
    assertFalse(PurchaseSample.KEY_CHECK in PlayCatalogue.subscriptions)
  }

  @Test
  fun `the gate takes a sample only with both a purchase and its signature, and the committed one reads`() {
    assertNotNull(parseLicenceSample(JSONObject().put("originalJson", purchase).put("signature", signed(purchase)).toString()))
    for (text in listOf("{\"originalJson\":null,\"signature\":null}", "{\"originalJson\":\"x\"}", "not json", "")) {
      assertNull(text, parseLicenceSample(text))
    }
    // The file is on the test classpath (it is empty until the owner sets the key).
    assertNotNull(javaClass.classLoader?.getResource(SAMPLE))
  }

  private fun licenceSample(): Pair<String, String>? =
      javaClass.classLoader?.getResourceAsStream(SAMPLE)?.use { parseLicenceSample(it.reader().readText()) }

  private fun parseLicenceSample(text: String): Pair<String, String>? =
      try {
        val sample = JSONObject(text)
        val json = sample.opt("originalJson") as? String
        val signature = sample.opt("signature") as? String
        if (json != null && signature != null) json to signature else null
      } catch (_: Exception) {
        null
      }

  /** Whether the purchase in [originalJson] is one of [SAMPLE_PRODUCTS] whose payment had not cleared. */
  private fun unlocksNothing(originalJson: String): Boolean =
      try {
        val purchase = JSONObject(originalJson)
        purchase.opt("purchaseState") == PENDING_IN_PLAY_JSON && purchase.optString("productId") in SAMPLE_PRODUCTS
      } catch (_: Exception) {
        false
      }

  private companion object {
    const val SAMPLE = "play-licence-sample.json"

    /** What the sample may be a purchase of: either subscription, or the capture build's hidden key check (CAPTURE.md §7). */
    val SAMPLE_PRODUCTS = PlayCatalogue.subscriptions + PurchaseSample.KEY_CHECK

    /** `purchaseState` of a pending purchase in the JSON Play signs (0 is purchased, 1 cancelled). */
    const val PENDING_IN_PLAY_JSON = 4
    const val NOT_PENDING =
        "play-licence-sample.json must hold a zero_pro, zero_pro_yearly or zero_key_check purchase captured while still pending (\"purchaseState\":4): " +
            "a paid one in a public repository can be replayed to unlock the app"
  }
}
