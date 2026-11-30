package com.anotherwhy.zero.billing

import android.util.Base64
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import org.json.JSONObject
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
      """{"orderId":"GPA.1","packageName":"com.anotherwhy.zero","productId":"zero_pro_lifetime","purchaseState":0,"purchaseToken":"t"}"""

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
    assertFalse(verifier.verified(purchase.replace("zero_pro_lifetime", "zero_pro"), signed(purchase)))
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

  private companion object {
    const val SAMPLE = "play-licence-sample.json"
  }
}
