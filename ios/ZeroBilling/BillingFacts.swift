import Foundation

/// What zero sells on the App Store (3.0): two auto-renewing subscriptions in the group
/// "zero Pro", and nothing sold once. The same identifiers as src/pro/products.ts;
/// contracts/billing-scenarios.json pins both sides.
public enum BillingCatalogue {
  public static let subscriptions = ["zero_pro_monthly", "zero_pro_yearly"]

  /// Each plan's own period, as the app reads it.
  static let periodByProduct: [String: String] = ["zero_pro_monthly": "month", "zero_pro_yearly": "year"]

  /// The period a plan is offered with, from StoreKit's period (unit name, count of units): its
  /// own one, exactly one unit of it, or nil, so a plan set up wrong is left out, never shown wrong.
  public static func offeredPeriod(productId: String, unit: String, value: Int) -> String? {
    guard value == 1, let own = periodByProduct[productId], own == unit else {
      return nil
    }
    return own
  }
}

/// What StoreKit says about one product, as plain values. The adapter
/// (StoreKitBilling) fills these in from StoreKit; everything after that is
/// the pure mapping below, tested from the fixture the JS side also reads.
public struct ProductFact: Codable, Equatable, Sendable {
  public var productId: String
  /// StoreKit's own signature check passed (`VerificationResult.verified`).
  public var verified: Bool
  /// The product is in `Transaction.currentEntitlements`: Apple's own list of what the customer
  /// is entitled to (a subscription that is subscribed or in its grace period). Nothing is
  /// reported as owned without it.
  public var entitled: Bool
  /// `Transaction.revocationDate` is set: refunded, or revoked.
  public var revoked: Bool
  /// `Transaction.expirationDate`.
  public var expiresAtMs: Int64?
  /// The current period is the free trial.
  public var freeTrial: Bool
  /// `Product.SubscriptionInfo.RenewalState` by name. Nil when StoreKit has no status for this
  /// product right now, or when the group's status is about another plan of the group.
  public var renewalState: String?
  /// `RenewalInfo.willAutoRenew`, when StoreKit verified the renewal information.
  public var willAutoRenew: Bool?
  /// A purchase that returned `.pending` (Ask to Buy, a bank's approval): no transaction yet.
  public var pending: Bool

  public init(
    productId: String, verified: Bool = true, entitled: Bool = false, revoked: Bool = false,
    expiresAtMs: Int64? = nil, freeTrial: Bool = false, renewalState: String? = nil, willAutoRenew: Bool? = nil,
    pending: Bool = false
  ) {
    self.productId = productId
    self.verified = verified
    self.entitled = entitled
    self.revoked = revoked
    self.expiresAtMs = expiresAtMs
    self.freeTrial = freeTrial
    self.renewalState = renewalState
    self.willAutoRenew = willAutoRenew
    self.pending = pending
  }
}

/// One line of the answer the app reads (src/pro/schema.ts `StoreRecord`).
public struct StoreRecord: Equatable, Sendable {
  public var productId: String
  public var status: String
  public var expiresAtMs: Int64?
  public var willRenew: Bool?
  public var verified: Bool
}

/// The store's answer (src/pro/schema.ts `StoreAnswer`): everything it knows, or that it cannot say.
public enum StoreAnswer: Equatable, Sendable {
  case known([StoreRecord])
  case unknown(reason: String)

  /// The JSON the app parses. Every key is always present: an absent value is `null`, never a missing key.
  public var json: String {
    let object: [String: Any]
    switch self {
    case .known(let records):
      object = [
        "kind": "known",
        "entitlements": records.map { record -> [String: Any] in
          [
            "productId": record.productId,
            "status": record.status,
            "expiresAtMs": record.expiresAtMs.map { NSNumber(value: $0) } ?? NSNull(),
            "willRenew": record.willRenew.map { NSNumber(value: $0) } ?? NSNull(),
            "verified": record.verified,
          ]
        },
      ]
    case .unknown(let reason):
      object = ["kind": "unknown", "reason": reason]
    }
    return BillingJSON.text(object)
  }
}

/// StoreKit facts to the answer. The store reports; it decides nothing: what
/// an answer means for Pro is src/pro/entitlement.ts, on both platforms.
public enum BillingAnswer {
  /// The names of `Product.SubscriptionInfo.RenewalState` this build understands.
  static let statusByRenewalState: [String: String] = [
    "subscribed": "active",
    "inGracePeriod": "grace",
    "inBillingRetryPeriod": "onHold",
    "expired": "expired",
    "revoked": "revoked",
  ]

  /// What the app is told about a product whose facts cannot be read either way: the record
  /// is passed on marked unverified, which the app neither grants nor ends Pro on, while the
  /// other products in the same answer still count.
  private static func unreadable(_ fact: ProductFact, status: String) -> StoreRecord {
    StoreRecord(
      productId: fact.productId, status: status, expiresAtMs: fact.expiresAtMs, willRenew: fact.willAutoRenew, verified: false)
  }

  /// A restore's answer (audit 2026-11-29 M5). A cache with nothing in it, read right after
  /// `AppStore.sync()` succeeded, is the App Store's own word that this Apple Account bought
  /// nothing: the app says "nothing to restore" (src/pro/entitlementStore.ts `NO_PURCHASES`).
  /// It stays "cannot say", so nothing is changed (L3). After a sync that failed or was
  /// cancelled, the empty cache keeps meaning only that the store could not be asked.
  public static func afterRestore(_ answer: StoreAnswer, synced: Bool) -> StoreAnswer {
    if synced, case .unknown(reason: "noTransactions") = answer {
      return .unknown(reason: "noPurchases")
    }
    return answer
  }

  public static func answer(facts all: [ProductFact]) -> StoreAnswer {
    let facts = all.filter { BillingCatalogue.subscriptions.contains($0.productId) }
    guard !facts.isEmpty else {
      // StoreKit holds nothing about any product zero sells. For someone who never bought,
      // that is all there is. For a buyer it is an empty cache (a restored phone that has not
      // reached the App Store yet, a signed-out Apple Account), not an ending: on this store
      // every ending leaves a transaction behind (a refund carries a revocation date, a lapsed
      // subscription its expiry). So it is "cannot say", and the app changes nothing (L3).
      return .unknown(reason: "noTransactions")
    }
    var records: [StoreRecord] = []
    // A purchase stops "waiting" once the store lists the product as owned.
    let owned = Set(facts.filter { !$0.pending && $0.entitled }.map(\.productId))
    for fact in facts {
      if fact.pending {
        if !owned.contains(fact.productId) {
          records.append(StoreRecord(productId: fact.productId, status: "pending", expiresAtMs: nil, willRenew: nil, verified: true))
        }
        continue
      }
      var status: String
      if fact.revoked {
        status = "revoked"
      } else if let state = fact.renewalState {
        if let known = statusByRenewalState[state] {
          status = known
        } else if fact.entitled {
          // A renewal state added after this build shipped. Apple's entitlement list is the
          // authority on who is entitled, and it lists this one.
          status = "active"
        } else {
          // Not listed, in a state this build cannot read: guessing either way is wrong for somebody.
          records.append(unreadable(fact, status: "expired"))
          continue
        }
      } else {
        // No status to be had (StoreKit could not load it). The entitlement list still says
        // whether the cached period counts; when it does not, the app gives a renewing
        // subscription an offline allowance from the cached end date.
        status = fact.entitled ? "active" : "expired"
      }
      if (status == "active" || status == "grace") && !fact.entitled {
        // The status says paid up and the entitlement list does not. Apple's list is the
        // authority on who is entitled, so this is not owned; it is not an ending either.
        records.append(unreadable(fact, status: status))
        continue
      }
      if status == "active" && fact.freeTrial {
        status = "trial"
      }
      records.append(
        StoreRecord(
          productId: fact.productId, status: status, expiresAtMs: fact.expiresAtMs, willRenew: fact.willAutoRenew,
          verified: fact.verified))
    }
    return .known(records)
  }
}

/// A product as offered to this buyer (src/pro/schema.ts `StoreProduct`).
public struct OfferedProduct: Equatable, Sendable {
  public var id: String
  public var displayPrice: String
  public var currencyCode: String
  /// The same price in millionths of the currency (`BillingJSON.micros`), so the app compares it
  /// exactly; nil when it cannot be said exactly (the product is still offered).
  public var priceMicros: Int64?
  /// "month" or "year". A product with any other period is not offered at all.
  public var period: String
  public var trialDays: Int?

  public init(
    id: String, displayPrice: String, currencyCode: String, priceMicros: Int64?, period: String, trialDays: Int?
  ) {
    self.id = id
    self.displayPrice = displayPrice
    self.currencyCode = currencyCode
    self.priceMicros = priceMicros
    self.period = period
    self.trialDays = trialDays
  }
}

public enum BillingJSON {
  static func text(_ object: Any) -> String {
    // The objects built in this file hold only strings, numbers, booleans, nulls, arrays and dictionaries.
    let data = (try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])) ?? Data("null".utf8)
    return String(decoding: data, as: UTF8.self)
  }

  public static func products(_ products: [OfferedProduct]) -> String {
    text(
      products.map { product -> [String: Any] in
        [
          "id": product.id,
          "displayPrice": product.displayPrice,
          "currencyCode": product.currencyCode,
          "priceMicros": product.priceMicros.map { NSNumber(value: $0) } ?? NSNull(),
          "period": product.period,
          "trialDays": product.trialDays.map { NSNumber(value: $0) } ?? NSNull(),
          // Google Play's offer token; the App Store has none.
          "offerToken": NSNull(),
        ] as [String: Any]
      })
  }

  /// A price (`Product.price`) in millionths, worked in Decimal so no Double rounding enters:
  /// 19.99 is exactly 19_990_000. Nil for a price that is not a whole number of millionths, is
  /// negative or is not a number.
  public static func micros(_ price: Decimal) -> Int64? {
    guard !price.isNaN, price >= 0 else { return nil }
    var scaled = price * Decimal(1_000_000)
    var whole = Decimal()
    NSDecimalRound(&whole, &scaled, 0, .plain)
    guard whole == scaled, whole <= Decimal(Int64.max) else { return nil }
    return NSDecimalNumber(decimal: whole).int64Value
  }

  /// Days of a free trial from its period: "2 weeks" is 14.
  public static func trialDays(unit: String, value: Int, count: Int) -> Int? {
    let perUnit: [String: Int] = ["day": 1, "week": 7, "month": 30, "year": 365]
    guard let days = perUnit[unit], value > 0, count > 0 else {
      return nil
    }
    return days * value * count
  }
}
