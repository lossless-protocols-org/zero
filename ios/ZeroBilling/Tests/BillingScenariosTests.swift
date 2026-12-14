import XCTest

@testable import ZeroBillingHost

/// The App Store side of contracts/billing-scenarios.json (3.0): for every
/// scenario, the facts StoreKit would report become exactly the answer the
/// fixture names. The JS suite checks what each answer means for Pro, so the
/// two sides cannot read one situation differently.
final class BillingScenariosTests: XCTestCase {
  func testTheCatalogueIsTheOneTheAppKnows() throws {
    let fixture = try Fixtures.scenarios()
    let products = try XCTUnwrap((fixture["products"] as? [String: Any])?["ios"] as? [String: [String]])
    XCTAssertEqual(products["subscription"], BillingCatalogue.subscriptions)
    // Monthly and yearly subscriptions only: nothing is sold once.
    XCTAssertEqual(Set(products.keys), ["subscription"])
    XCTAssertEqual(BillingCatalogue.subscriptions, ["zero_pro_monthly", "zero_pro_yearly"])
  }

  func testEveryScenarioMapsToItsAnswer() throws {
    let fixture = try Fixtures.scenarios()
    let scenarios = try XCTUnwrap(fixture["scenarios"] as? [[String: Any]])
    var checked = 0
    for scenario in scenarios {
      let name = try XCTUnwrap(scenario["name"] as? String)
      // A scenario with no App Store side is Google Play's (PlayAnswerScenariosTest.kt).
      guard let ios = scenario["ios"] as? [String: Any] else { continue }
      checked += 1
      let factsData = try JSONSerialization.data(withJSONObject: try XCTUnwrap(ios["facts"], name))
      let facts = try JSONDecoder().decode([ProductFact].self, from: factsData)
      let expected = try XCTUnwrap(ios["answer"] as? NSObject, name)
      let answer = BillingAnswer.answer(facts: facts)
      XCTAssertEqual(try Fixtures.json(answer.json), expected, name)
    }
    // Exactly as many as the fixture holds for the App Store: a scenario whose "ios" key is
    // misspelt is skipped above, and only this number notices (billingScenarios.test.ts holds the same one).
    XCTAssertEqual(checked, 26, "scenarios with an App Store side")
  }

  /// M5 (audit 2026-11-29): an App Review tester who never bought taps Restore purchases.
  func testARestoreThatSyncedAndFoundNothingSaysNoPurchases() {
    let empty = BillingAnswer.answer(facts: [])
    XCTAssertEqual(BillingAnswer.afterRestore(empty, synced: true).json, #"{"kind":"unknown","reason":"noPurchases"}"#)
    // The sync failed or was cancelled: the empty cache still only cannot say.
    XCTAssertEqual(BillingAnswer.afterRestore(empty, synced: false).json, #"{"kind":"unknown","reason":"noTransactions"}"#)
    // Anything the cache does hold is passed on as it is.
    let owned = StoreAnswer.known([
      StoreRecord(productId: "zero_pro_yearly", status: "trial", expiresAtMs: 1_800_000_000_000, willRenew: true, verified: true)
    ])
    XCTAssertEqual(BillingAnswer.afterRestore(owned, synced: true).json, owned.json)
  }

  func testAnAbsentValueIsWrittenAsNullNeverLeftOut() throws {
    let answer = StoreAnswer.known([
      StoreRecord(productId: "zero_pro_yearly", status: "pending", expiresAtMs: nil, willRenew: nil, verified: true)
    ])
    XCTAssertEqual(
      answer.json,
      #"{"entitlements":[{"expiresAtMs":null,"productId":"zero_pro_yearly","status":"pending","verified":true,"willRenew":null}],"kind":"known"}"#
    )
    XCTAssertEqual(StoreAnswer.unknown(reason: "x").json, #"{"kind":"unknown","reason":"x"}"#)
  }

  func testProductsAreWrittenInTheShapeTheAppReads() throws {
    let json = BillingJSON.products([
      OfferedProduct(
        id: "zero_pro_monthly", displayPrice: "₹99.00", currencyCode: "INR", priceMicros: 99_000_000, period: "month",
        trialDays: 14),
      OfferedProduct(
        id: "zero_pro_yearly", displayPrice: "₹999.00", currencyCode: "INR", priceMicros: nil, period: "year",
        trialDays: nil),
    ])
    let expected = try Fixtures.json(
      #"""
      [{"id":"zero_pro_monthly","displayPrice":"₹99.00","currencyCode":"INR","priceMicros":99000000,"period":"month","trialDays":14,"offerToken":null},
       {"id":"zero_pro_yearly","displayPrice":"₹999.00","currencyCode":"INR","priceMicros":null,"period":"year","trialDays":null,"offerToken":null}]
      """#)
    XCTAssertEqual(try Fixtures.json(json), expected)
  }

  /// The price in millionths, from the store's Decimal without passing through a Double, so the app
  /// can compare it exactly with the planned launch figure (src/pro/regularPrice.ts).
  func testAPriceIsCountedInExactMillionths() throws {
    let cases: [(String, Int64)] = [
      ("19.99", 19_990_000), ("22.99", 22_990_000), ("6.99", 6_990_000), ("54.90", 54_900_000),
      ("319.99", 319_990_000), ("699", 699_000_000), ("249000", 249_000_000_000), ("0", 0),
    ]
    for (text, micros) in cases {
      XCTAssertEqual(BillingJSON.micros(try XCTUnwrap(Decimal(string: text))), micros, text)
    }
    // Finer than a millionth, negative or not a number: no figure (the app then names no later price).
    XCTAssertNil(BillingJSON.micros(try XCTUnwrap(Decimal(string: "19.9900001"))))
    XCTAssertNil(BillingJSON.micros(try XCTUnwrap(Decimal(string: "-1"))))
    XCTAssertNil(BillingJSON.micros(Decimal.nan))
  }

  func testALifetimeTransactionIsNotZerosAnyMore() {
    let lifetime = ProductFact(productId: "zero_pro_lifetime", entitled: true)
    XCTAssertEqual(BillingAnswer.answer(facts: [lifetime]), .unknown(reason: "noTransactions"))
    let yearly = ProductFact(productId: "zero_pro_yearly", entitled: true, renewalState: "subscribed", willAutoRenew: true)
    XCTAssertEqual(
      BillingAnswer.answer(facts: [lifetime, yearly]),
      .known([StoreRecord(productId: "zero_pro_yearly", status: "active", expiresAtMs: nil, willRenew: true, verified: true)]))
  }

  /// Each plan is offered only with its own period; anything else is left out, not shown wrong.
  func testEachPlanIsOfferedOnlyWithItsOwnPeriod() {
    XCTAssertEqual(BillingCatalogue.offeredPeriod(productId: "zero_pro_monthly", unit: "month", value: 1), "month")
    XCTAssertEqual(BillingCatalogue.offeredPeriod(productId: "zero_pro_yearly", unit: "year", value: 1), "year")
    XCTAssertNil(BillingCatalogue.offeredPeriod(productId: "zero_pro_monthly", unit: "year", value: 1))
    XCTAssertNil(BillingCatalogue.offeredPeriod(productId: "zero_pro_yearly", unit: "month", value: 1))
    XCTAssertNil(BillingCatalogue.offeredPeriod(productId: "zero_pro_yearly", unit: "month", value: 12))
    XCTAssertNil(BillingCatalogue.offeredPeriod(productId: "zero_pro_monthly", unit: "month", value: 2))
    XCTAssertNil(BillingCatalogue.offeredPeriod(productId: "zero_pro_monthly", unit: "week", value: 4))
    XCTAssertNil(BillingCatalogue.offeredPeriod(productId: "zero_pro_lifetime", unit: "year", value: 1))
  }

  func testATrialIsCountedInDays() {
    XCTAssertEqual(BillingJSON.trialDays(unit: "week", value: 2, count: 1), 14)
    XCTAssertEqual(BillingJSON.trialDays(unit: "day", value: 3, count: 1), 3)
    XCTAssertEqual(BillingJSON.trialDays(unit: "week", value: 1, count: 2), 14)
    XCTAssertEqual(BillingJSON.trialDays(unit: "month", value: 1, count: 1), 30)
    XCTAssertEqual(BillingJSON.trialDays(unit: "year", value: 1, count: 1), 365)
    XCTAssertNil(BillingJSON.trialDays(unit: "fortnight", value: 1, count: 1))
    XCTAssertNil(BillingJSON.trialDays(unit: "week", value: 0, count: 1))
  }
}
