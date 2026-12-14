package com.anotherwhy.zero.billing

import org.json.JSONArray
import org.json.JSONObject

/** One pricing phase of a subscription offer (`ProductDetails.PricingPhase`). */
data class OfferPhase(
    val priceMicros: Long,
    val formattedPrice: String,
    val currencyCode: String,
    /** ISO 8601, as Play gives it: "P1M", "P2W", "P14D". */
    val billingPeriod: String,
    val cycleCount: Int,
    /** True for the phase that repeats until cancelled (`RecurrenceMode.INFINITE_RECURRING`). */
    val recurring: Boolean,
)

/** One way to buy a subscription (`ProductDetails.SubscriptionOfferDetails`). */
data class SubscriptionOffer(
    val basePlanId: String,
    /** Null for the base plan itself. */
    val offerId: String?,
    val offerToken: String,
    val phases: List<OfferPhase>,
)

/** A subscription as Play describes it to this buyer, reduced to what the app shows and buys. */
data class PlayProduct(
    val productId: String,
    /** Every offer this buyer is eligible for. */
    val offers: List<SubscriptionOffer> = emptyList(),
)

/** A product as offered to this buyer (src/pro/schema.ts `StoreProduct`). */
data class OfferedProduct(
    val id: String,
    val displayPrice: String,
    val currencyCode: String,
    /** The same price in millionths (Play's `priceAmountMicros`), so the app compares it exactly. */
    val priceMicros: Long,
    /** "month" or "year": a product with no period is not offered. */
    val period: String,
    val trialDays: Int?,
    val offerToken: String?,
)

object PlayOffers {
  /**
   * The offer zero sells for [productId]: the free trial on that subscription's
   * own base plan where Play says this buyer is eligible for it (Play returns
   * only eligible offers), otherwise the base plan itself. Null when that plan
   * is not on offer, or [productId] is not something zero sells.
   */
  fun chosen(productId: String, offers: List<SubscriptionOffer>): SubscriptionOffer? {
    val plan = PlayCatalogue.plans[productId] ?: return null
    val own = offers.filter { it.basePlanId == plan.basePlanId }
    return own.firstOrNull { it.offerId == PlayCatalogue.TRIAL_OFFER } ?: own.firstOrNull { it.offerId == null }
  }

  /** Days in an ISO 8601 period of one unit ("P14D", "P2W", "P1M", "P1Y"), or null for anything else. */
  fun days(period: String): Int? {
    val match = Regex("^P(\\d+)([DWMY])$").matchEntire(period) ?: return null
    val count = match.groupValues[1].toIntOrNull() ?: return null
    val unit =
        when (match.groupValues[2]) {
          "D" -> 1
          "W" -> 7
          "M" -> 30
          else -> 365
        }
    return (count * unit).takeIf { it > 0 }
  }

  /** What the app is told about a product, or null when it cannot be described truthfully (so it is not offered). */
  fun offered(product: PlayProduct): OfferedProduct? {
    val plan = PlayCatalogue.plans[product.productId] ?: return null
    val offer = chosen(product.productId, product.offers) ?: return null
    // What the buyer pays once any introduction is over: the phase that repeats.
    val paid = offer.phases.lastOrNull { it.recurring } ?: return null
    // The card names the period ("a month", "a year"); a plan billed over another length is not what it says.
    if (paid.billingPeriod != plan.billingPeriod) return null
    val free = offer.phases.firstOrNull()?.takeIf { it.priceMicros == 0L && !it.recurring }
    val trialDays = free?.let { phase -> days(phase.billingPeriod)?.let { it * phase.cycleCount.coerceAtLeast(1) } }
    return OfferedProduct(
        product.productId,
        paid.formattedPrice,
        paid.currencyCode,
        priceMicros = paid.priceMicros,
        period = plan.period,
        trialDays = trialDays,
        offerToken = offer.offerToken,
    )
  }

  /** The JSON the app parses, in the order the app asked. Every key is always present. */
  fun json(ids: List<String>, products: List<PlayProduct>): String {
    val byId = products.mapNotNull(::offered).associateBy { it.id }
    return JSONArray(
            ids.distinct().mapNotNull(byId::get).map { product ->
              JSONObject()
                  .put("id", product.id)
                  .put("displayPrice", product.displayPrice)
                  .put("currencyCode", product.currencyCode)
                  .put("priceMicros", product.priceMicros)
                  .put("period", product.period)
                  .put("trialDays", product.trialDays ?: JSONObject.NULL)
                  .put("offerToken", product.offerToken ?: JSONObject.NULL)
            })
        .toString()
  }
}
