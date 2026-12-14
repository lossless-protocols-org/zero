import XCTest

@testable import ZeroShared

/// N-56 (launch fix run, Wave 12; ruling C7 extended): with amounts hidden the money-in line
/// shows its mask, but VoiceOver says "Money in hidden", as the figures say "November spending
/// hidden". With amounts shown the line is read as written. Twin of WidgetIncomeSpeechTest.kt,
/// on the same contract file.
final class WidgetIncomeSpeechTests: XCTestCase {
  private func snapshot(_ key: String, editing edit: (inout [String: Any]) -> Void = { _ in }) throws -> WidgetSnapshot {
    try XCTUnwrap(WidgetSnapshot.parse(try Fixtures.contract(key, editing: edit)), "\(key) did not parse")
  }

  func testHiddenAmountsTheLineIsSpokenAsHiddenNeverTheMask() throws {
    let s = try snapshot("hidden")
    XCTAssertEqual(s.incomeLine, "Received •••• · Kept ••••")
    XCTAssertEqual(s.spokenIncome, "Money in hidden")
  }

  func testAmountsShownTheLineIsSpokenAsWritten() throws {
    let s = try snapshot("ready")
    XCTAssertEqual(s.spokenIncome, s.incomeLine)
    XCTAssertNotNil(s.spokenIncome)
  }

  func testNoMoneyInNothingToSpeak() throws {
    XCTAssertNil(try snapshot("underBudget").spokenIncome)
  }

  func testASnapshotFromBeforeN56IsReadAsWritten() throws {
    let s = try snapshot("hidden") { object in
      var labels = object["labels"] as? [String: Any] ?? [:]
      labels.removeValue(forKey: "hiddenIncome")
      object["labels"] = labels
    }
    XCTAssertEqual(s.spokenIncome, s.incomeLine)
  }
}
