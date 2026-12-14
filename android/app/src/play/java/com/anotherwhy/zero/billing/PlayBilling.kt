package com.anotherwhy.zero.billing

import android.app.Activity

/**
 * Google Play behind the NativeBilling spec (3.0). It reports what Play says
 * and decides nothing about Pro: facts go through [PlayAnswer] to the app, and
 * src/pro/entitlement.ts decides what they mean.
 *
 * Nothing here contacts a server of zero's, and zero itself makes no network
 * call: every request is an inter-process call to the Play Store app, which
 * answers from its own cache.
 *
 * Main thread only: [store] calls back there, and the module calls in there.
 */
class PlayBilling(
    private val store: PlayStore,
    private val verifier: PurchaseVerifier,
    /**
     * The purchase-sample capture build only (BuildConfig.LOG_PURCHASE_SAMPLE, launch items
     * B-11, B-17; null in every other build): hears one [PurchaseSample.line] per purchase Play
     * reports, and lets Play's sheet open without a licence key, because the key cannot be set
     * before a pending sample exists. Nothing is granted or acknowledged without the key.
     */
    private val capture: ((String) -> Unit)? = null,
    /** Runs the block on the main thread after so many milliseconds (the module passes the main looper's handler). */
    private val later: (delayMs: Long, run: () -> Unit) -> Unit,
) {
  /** Called when Play reports purchases outside a query. */
  var onChange: (() -> Unit)? = null
    private set

  /** Sets who hears of changes: the module of the React instance that is running. */
  fun listen(listener: () -> Unit) {
    onChange = listener
  }

  /** The purchase sheet that is open, if any: its product and where to send the outcome. */
  private var inFlight: Pair<String, (String) -> Unit>? = null

  /** Where the outcome of the capture build's open key-check sheet goes, if one is open. */
  private var keyCheckInFlight: ((String) -> Unit)? = null

  init {
    store.onPurchasesUpdated = ::purchasesUpdated
  }

  /** True when Play's sheet may be opened: the build can verify purchases, or it is the capture build. */
  private val canSell: Boolean
    get() = verifier.canVerify || capture != null

  /** True when this build can sell and Play's billing service answers. */
  fun isAvailable(done: (Boolean) -> Unit) {
    if (!canSell) return done(false)
    store.connect { done(it.ok) }
  }

  /**
   * The answer the app reads (JSON, src/pro/schema.ts `StoreAnswer`). Any
   * failure, of the connection or of the query, is "cannot say": zero ends
   * Pro only on a positive answer (law L3), and half an answer is not one.
   */
  fun entitlements(done: (String) -> Unit) {
    if (!verifier.canVerify) return done(StoreAnswer.Unknown("noLicenceKey").json)
    val answer = once(done)
    fun cannotSay(reason: String) = answer(StoreAnswer.Unknown(reason).json)
    // A query Play never answers must not leave the app waiting: it asks one question at a
    // time, so every later refresh and every Restore would wait behind this one.
    later(ANSWER_TIMEOUT_MS) { cannotSay(TIMEOUT) }
    store.connect { connected ->
      if (!connected.ok) return@connect cannotSay(connected.name)
      subscriptions { subscriptions, held ->
        if (!subscriptions.ok) return@subscriptions cannotSay(subscriptions.name)
        // Acknowledged as soon as seen: the three days are running.
        acknowledgeDelivered(held)
        answer(PlayAnswer.answer(held.flatMap(::facts)).json)
      }
    }
  }

  /**
   * [done], at most once: the first answer is the answer. One that comes after the time ran
   * out is dropped; the app was told "cannot say" and asks again on its next foreground.
   * Not synchronised: [PlayStore] calls back on the main thread, where [later] also runs.
   */
  private fun <T> once(done: (T) -> Unit): (T) -> Unit {
    var answered = false
    return { value ->
      if (!answered) {
        answered = true
        done(value)
      }
    }
  }

  /**
   * The subscriptions held, suspended ones included where this Play Store can
   * say. One that cannot (its billing service predates the question) refuses
   * the whole query; asked again without it, it returns the active ones, and
   * a suspended one is then simply absent, which also means no access.
   * Without this second question such a phone would never get an answer, and
   * a buyer on it would never get Pro.
   */
  private fun subscriptions(done: (StoreResult, List<StorePurchase>) -> Unit) {
    store.purchases(includeSuspended = true) { result, held ->
      if (result.name != StoreResult.FEATURE_NOT_SUPPORTED) return@purchases done(result, held)
      store.purchases(includeSuspended = false, done)
    }
  }

  /** The products among [ids] as Play offers them to this buyer (JSON, `StoreProduct[]`), or [failed] with why. */
  fun products(ids: List<String>, done: (String) -> Unit, failed: (String) -> Unit) {
    val wanted = ids.filter { it in PlayCatalogue.subscriptions }.distinct()
    if (wanted.isEmpty() || !canSell) return done("[]")
    // The products, or why not: one of the two, once. A query Play never answers is a failure
    // after a while, so the sheet stops loading and offers to ask again.
    val end = once<() -> Unit> { it() }
    val fail = { reason: String -> end { failed(reason) } }
    later(ANSWER_TIMEOUT_MS) { fail(TIMEOUT) }
    store.connect { connected ->
      if (!connected.ok) return@connect fail(connected.name)
      store.products(wanted) { result, products ->
        if (!result.ok) return@products fail(result.name)
        end { done(PlayOffers.json(ids, products)) }
      }
    }
  }

  /**
   * Opens Play's purchase sheet and reports how it ended (src/pro/schema.ts
   * `PurchaseOutcome`). "purchased" only for a verified, paid purchase;
   * "pending" for one still clearing, which unlocks nothing.
   */
  fun purchase(activity: Activity?, productId: String, offerToken: String?, done: (String) -> Unit) {
    if (productId !in PlayCatalogue.subscriptions || !canSell) return done("unavailable")
    if (activity == null) return done("failed")
    // One sheet at a time: Play reports the outcome without saying which request it answers.
    // Play's sheet covers the app, so a new request means the last sheet is gone, whether or
    // not Play ever said how it ended: that request is closed, so it cannot block this one.
    finish("failed")
    finishKeyCheck("failed (closed by a new request)")
    inFlight = productId to done
    store.connect { connected ->
      if (!connected.ok) return@connect finish(outcomeOf(connected))
      // Abandoned while connecting: nobody would hear how the sheet ends, so it is not opened.
      if (inFlight == null) return@connect
      store.launch(activity, productId, offerToken?.takeIf { it.isNotEmpty() }) { launched ->
        // Opened: the outcome arrives in purchasesUpdated. Not opened: this is the outcome.
        if (!launched.ok) finish(outcomeOf(launched))
      }
    }
  }

  /**
   * The capture build only (B-17, CAPTURE.md §7): opens Play's sheet for the hidden one-time
   * product [PurchaseSample.KEY_CHECK], so a licence tester can make a pending purchase with
   * Play's slow test card, and [capture] writes it as the licence-key sample. Every other build
   * answers "unavailable" and asks Play nothing. Nothing is granted, acknowledged or consumed:
   * [PlayAnswer] and [acknowledgeDelivered] take [PlayCatalogue.subscriptions] only.
   *
   * [done] hears the outcome once, with Play's own name for any failure, for logcat:
   * "pending", "cleared" (the payment went through; still not Pro), or e.g.
   * "unavailable (ITEM_UNAVAILABLE)".
   */
  fun keyCheck(activity: Activity?, done: (String) -> Unit) {
    if (capture == null) return done("unavailable")
    if (activity == null) return done("failed (no activity)")
    // One sheet at a time, as in purchase().
    finish("failed")
    finishKeyCheck("failed (closed by a new request)")
    keyCheckInFlight = done
    store.connect { connected ->
      if (!connected.ok) return@connect finishKeyCheck(described(connected))
      if (keyCheckInFlight == null) return@connect
      store.launchOneTime(activity, PurchaseSample.KEY_CHECK) { launched ->
        if (!launched.ok) finishKeyCheck(described(launched))
      }
    }
  }

  private fun finishKeyCheck(outcome: String) {
    val done = keyCheckInFlight ?: return
    keyCheckInFlight = null
    done(outcome)
  }

  private fun described(result: StoreResult) = "${outcomeOf(result)} (${result.name})"

  /**
   * A module is going away: nobody is left to hear how an open sheet ends.
   * Its [listener] stops hearing of changes, unless a newer module's has
   * already taken its place (a reload can create the new one first).
   */
  fun abandon(listener: () -> Unit) {
    finish("failed")
    if (onChange === listener) onChange = null
  }

  private fun finish(outcome: String) {
    val (_, done) = inFlight ?: return
    inFlight = null
    done(outcome)
  }

  private fun purchasesUpdated(result: StoreResult, purchases: List<StorePurchase>) {
    capture?.let { write -> purchases.forEach { write(PurchaseSample.line(it)) } }
    acknowledgeDelivered(purchases)
    inFlight?.let { (productId, _) ->
      val mine = purchases.filter { productId in it.productIds }
      when {
        !result.ok -> finish(outcomeOf(result))
        // News of something else (the other subscription renewing while the sheet is open):
        // this sheet has not ended yet.
        mine.isEmpty() -> Unit
        mine.any { it.state == PlayAnswer.PURCHASED && isVerified(it) } -> finish("purchased")
        mine.any { it.state == PlayAnswer.PENDING } -> finish("pending")
        // Reported as bought, but not something Play signed for this app.
        else -> finish("failed")
      }
    }
    keyCheckInFlight?.let {
      val mine = purchases.filter { PurchaseSample.KEY_CHECK in it.productIds }
      when {
        !result.ok -> finishKeyCheck(described(result))
        mine.isEmpty() -> Unit
        mine.any { it.state == PlayAnswer.PENDING } -> finishKeyCheck("pending")
        // Paid for: still nothing granted, acknowledged or consumed.
        mine.any { it.state == PlayAnswer.PURCHASED } -> finishKeyCheck("cleared")
        else -> finishKeyCheck("failed (${mine.first().state})")
      }
    }
    // Also with no sheet open: a payment that cleared, a purchase made in the Play Store.
    onChange?.invoke()
  }

  private fun outcomeOf(result: StoreResult): String =
      when (result.code) {
        StoreResult.Code.USER_CANCELED -> "cancelled"
        StoreResult.Code.ALREADY_OWNED -> "alreadyOwned"
        StoreResult.Code.UNAVAILABLE -> "unavailable"
        StoreResult.Code.OK,
        StoreResult.Code.ERROR -> "failed"
      }

  private fun isVerified(purchase: StorePurchase) = verifier.verified(purchase.originalJson, purchase.signature)

  private fun facts(purchase: StorePurchase): List<PurchaseFact> {
    val verified = isVerified(purchase)
    return purchase.productIds.map { productId ->
      PurchaseFact(productId, purchase.state, purchase.suspended, purchase.autoRenewing, verified)
    }
  }

  /**
   * Acknowledges every paid, verified purchase of zero's that is not yet
   * acknowledged: in the listener and on every query, because Play refunds a
   * purchase left unacknowledged for three days. Never a pending one (Play
   * forbids it), never one that failed verification (it was not delivered).
   * A failure is tried again on the next query.
   */
  private fun acknowledgeDelivered(purchases: List<StorePurchase>) {
    purchases
        .filter { it.state == PlayAnswer.PURCHASED && !it.acknowledged }
        .filter { purchase -> purchase.productIds.isNotEmpty() && purchase.productIds.all { it in PlayCatalogue.subscriptions } }
        .filter(::isVerified)
        .forEach { store.acknowledge(it.token) {} }
  }

  companion object {
    /**
     * How long Play has to answer a question, in all: the connection (which has its own 10
     * seconds in [GooglePlayStore]) and the queries after it. Never applied to a purchase: Play's sheet
     * is open for as long as the buyer needs.
     */
    const val ANSWER_TIMEOUT_MS = 20_000L

    /** The reason given when it did not; the app reads it as "cannot say" (law L3). */
    const val TIMEOUT = "timeout"
  }
}
