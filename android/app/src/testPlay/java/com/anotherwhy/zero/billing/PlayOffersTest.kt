package com.anotherwhy.zero.billing

import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Which offer zero sells, and how a product is described to the app (3.0). */
class PlayOffersTest {
  private val paid = OfferPhase(99_000_000, "₹99.00", "INR", "P1M", cycleCount = 0, recurring = true)
  private val free = OfferPhase(0, "Free", "INR", "P2W", cycleCount = 1, recurring = false)
  private val basePlan = SubscriptionOffer("monthly", offerId = null, offerToken = "base-token", phases = listOf(paid))
  private val trial = SubscriptionOffer("monthly", offerId = "trial14", offerToken = "trial-token", phases = listOf(free, paid))

  private val paidYearly = OfferPhase(999_000_000, "₹999.00", "INR", "P1Y", cycleCount = 0, recurring = true)
  private val yearlyBase = SubscriptionOffer("yearly", offerId = null, offerToken = "yearly-base-token", phases = listOf(paidYearly))
  private val yearlyTrial = SubscriptionOffer("yearly", offerId = "trial14", offerToken = "yearly-trial-token", phases = listOf(free, paidYearly))

  private fun subscription(vararg offers: SubscriptionOffer) = PlayProduct("zero_pro", offers = offers.toList())

  private fun yearly(vararg offers: SubscriptionOffer) = PlayProduct("zero_pro_yearly", offers = offers.toList())

  @Test
  fun `the free trial is chosen where Play offers it, the base plan where it does not`() {
    assertEquals(trial, PlayOffers.chosen("zero_pro", listOf(basePlan, trial)))
    // Play returns only the offers this buyer is eligible for: no trial here means none to give.
    assertEquals(basePlan, PlayOffers.chosen("zero_pro", listOf(basePlan)))
  }

  @Test
  fun `an offer of another base plan, or one zero does not know, is never chosen`() {
    val yearly = basePlan.copy(basePlanId = "yearly")
    val winback = trial.copy(offerId = "winback")
    assertNull(PlayOffers.chosen("zero_pro", listOf(yearly)))
    assertNull(PlayOffers.chosen("zero_pro", listOf(winback)))
    assertEquals(basePlan, PlayOffers.chosen("zero_pro", listOf(yearly, winback, basePlan)))
    assertNull(PlayOffers.chosen("zero_pro", emptyList()))
    // Each subscription sells its own base plan only: the monthly plan on the yearly product is not it.
    assertNull(PlayOffers.chosen("zero_pro_yearly", listOf(basePlan, trial)))
    assertEquals(yearlyTrial, PlayOffers.chosen("zero_pro_yearly", listOf(basePlan, yearlyBase, yearlyTrial)))
    assertEquals(yearlyBase, PlayOffers.chosen("zero_pro_yearly", listOf(trial, yearlyBase)))
    // Something zero does not sell has no plan to choose.
    assertNull(PlayOffers.chosen("zero_pro_lifetime", listOf(basePlan, trial)))
  }

  @Test
  fun `a trial is described with the price that follows it, and its length in days`() {
    assertEquals(
        OfferedProduct("zero_pro", "₹99.00", "INR", priceMicros = 99_000_000, period = "month", trialDays = 14, offerToken = "trial-token"),
        PlayOffers.offered(subscription(basePlan, trial)),
    )
    assertEquals(
        OfferedProduct("zero_pro", "₹99.00", "INR", priceMicros = 99_000_000, period = "month", trialDays = null, offerToken = "base-token"),
        PlayOffers.offered(subscription(basePlan)),
    )
    assertEquals(
        OfferedProduct("zero_pro_yearly", "₹999.00", "INR", priceMicros = 999_000_000, period = "year", trialDays = 14, offerToken = "yearly-trial-token"),
        PlayOffers.offered(yearly(yearlyBase, yearlyTrial)),
    )
    assertEquals(
        OfferedProduct("zero_pro_yearly", "₹999.00", "INR", priceMicros = 999_000_000, period = "year", trialDays = null, offerToken = "yearly-base-token"),
        PlayOffers.offered(yearly(yearlyBase)),
    )
  }

  @Test
  fun `a subscription that cannot be described truthfully is not offered`() {
    // Each card names its period ("a month", "a year"): a plan billed over another length is not what it says.
    assertNull(PlayOffers.offered(subscription(basePlan.copy(phases = listOf(paid.copy(billingPeriod = "P1Y"))))))
    assertNull(PlayOffers.offered(yearly(yearlyBase.copy(phases = listOf(paidYearly.copy(billingPeriod = "P1M"))))))
    for (other in listOf("P1W", "P3M", "P6M", "P2Y", "")) {
      assertNull(other, PlayOffers.offered(yearly(yearlyBase.copy(phases = listOf(paidYearly.copy(billingPeriod = other))))))
    }
    // No phase that repeats: nothing to call the price.
    assertNull(PlayOffers.offered(subscription(basePlan.copy(phases = listOf(free)))))
    assertNull(PlayOffers.offered(subscription()))
    // A product zero does not sell, and the lifetime products that are no longer sold, are never offered.
    for (id in listOf("zero_pro_gold", "zero_pro_lifetime", "zero_pro_lifetime_thanks")) {
      assertNull(id, PlayOffers.offered(PlayProduct(id, offers = listOf(basePlan, trial))))
    }
  }

  @Test
  fun `the numeric price is the repeating phase's, exact in micros, never the free trial's zero`() {
    // The launch figure the sheet compares against (src/pro/regularPrice.ts): $19.99 is 19_990_000 exactly.
    val usd = OfferPhase(19_990_000, "$19.99", "USD", "P1Y", cycleCount = 0, recurring = true)
    val freeUsd = free.copy(currencyCode = "USD")
    val offer = yearlyTrial.copy(phases = listOf(freeUsd, usd))
    assertEquals(19_990_000L, PlayOffers.offered(yearly(yearlyBase.copy(phases = listOf(usd)), offer))?.priceMicros)
    val json = JSONArray(PlayOffers.json(listOf("zero_pro_yearly"), listOf(yearly(offer)))).getJSONObject(0)
    assertEquals(19_990_000L, json.getLong("priceMicros"))
    assertEquals("$19.99", json.getString("displayPrice"))
  }

  @Test
  fun `a discounted first month is not called a free trial`() {
    val intro = OfferPhase(49_000_000, "₹49.00", "INR", "P1M", cycleCount = 1, recurring = false)
    val offer = trial.copy(phases = listOf(intro, paid))
    assertEquals(null, PlayOffers.offered(subscription(offer))?.trialDays)
    assertEquals("₹99.00", PlayOffers.offered(subscription(offer))?.displayPrice)
  }

  @Test
  fun `a period is counted in days`() {
    assertEquals(14, PlayOffers.days("P14D"))
    assertEquals(14, PlayOffers.days("P2W"))
    assertEquals(30, PlayOffers.days("P1M"))
    assertEquals(365, PlayOffers.days("P1Y"))
    for (unreadable in listOf("", "P", "P0D", "P1M2D", "14D", "PT1H", "P-1D")) {
      assertNull(unreadable, PlayOffers.days(unreadable))
    }
  }

  @Test
  fun `products are written in the shape the app reads, in the order it asked, each once`() {
    val json =
        PlayOffers.json(
            listOf("zero_pro_yearly", "zero_pro_gold", "zero_pro", "zero_pro_yearly"),
            listOf(subscription(basePlan, trial), yearly(yearlyBase)),
        )
    val expected =
        JSONArray(
            """
            [{"id":"zero_pro_yearly","displayPrice":"₹999.00","currencyCode":"INR","priceMicros":999000000,"period":"year","trialDays":null,"offerToken":"yearly-base-token"},
             {"id":"zero_pro","displayPrice":"₹99.00","currencyCode":"INR","priceMicros":99000000,"period":"month","trialDays":14,"offerToken":"trial-token"}]
            """)
    assertEquals(expected.toString(), JSONArray(json).toString())
  }
}
