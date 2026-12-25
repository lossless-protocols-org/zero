import SwiftUI
import UIKit
import XCTest

@testable import ZeroShared

/// contracts/widget-assets.json, read on the iOS side (launch item E-10): each colour the
/// contract gives an `ios` name is the colour `ZeroColors` really resolves to, light and dark.
/// scripts/widget-assets.mjs --check compares the generated text; this reads what is drawn.
/// The Kotlin twin is WidgetAssetsContractTest.kt.
final class WidgetAssetsContractTests: XCTestCase {
  private struct Role: Decodable {
    var ios: String?
    var light: String
    var dark: String
  }
  private struct Contract: Decodable {
    var palette: [String: Role]
  }

  /// `ZeroColors` by the name the contract uses for it.
  private let colors: [String: Color] = [
    "warning": ZeroColors.warning,
    "accent": ZeroColors.accent,
    "onAccent": ZeroColors.onAccent,
    "surface": ZeroColors.surface,
  ]

  private func hex(_ color: Color, _ style: UIUserInterfaceStyle) -> String {
    let resolved = UIColor(color).resolvedColor(with: UITraitCollection(userInterfaceStyle: style))
    var (r, g, b, a): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
    resolved.getRed(&r, green: &g, blue: &b, alpha: &a)
    return String(
      format: "#%02X%02X%02X", Int((r * 255).rounded()), Int((g * 255).rounded()), Int((b * 255).rounded()))
  }

  func testEveryColourTheContractNamesForIOSIsTheOneDrawn() throws {
    let contract = try JSONDecoder().decode(Contract.self, from: Fixtures.data("widget-assets.json"))
    let named = contract.palette.values.filter { $0.ios != nil }
    XCTAssertEqual(Set(named.compactMap(\.ios)), Set(colors.keys), "the contract and ZeroColors name the same colours")
    for role in named {
      let name = try XCTUnwrap(role.ios)
      let color = try XCTUnwrap(colors[name], "ZeroColors has no \(name)")
      XCTAssertEqual(hex(color, .light), role.light.uppercased(), "\(name), light")
      XCTAssertEqual(hex(color, .dark), role.dark.uppercased(), "\(name), dark")
    }
  }
}
