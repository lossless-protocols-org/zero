import Foundation
import XCTest

@testable import ZeroBackup

/// The encrypted backup format, iOS side (3.0, plan P10), against the vectors
/// Node's crypto wrote (contracts/backup-format.json; Android reads the same
/// file): every case opens, every reject is refused with the same answer, and
/// a file this side writes carries the reference header and opens again.
final class BackupFormatTests: XCTestCase {
  struct Case: Decodable {
    let name, passphrase, openWith, saltHex, nonceHex, plaintext, keyHex, headerHex, fileBase64: String
    let iterations: Int
    let writtenAtMs: UInt64
  }

  struct Reject: Decodable {
    let name, passphrase, error, fileBase64: String
  }

  struct Contract: Decodable {
    let cases: [Case]
    let rejects: [Reject]
  }

  /// The repository root: this file is ios/ZeroBackup/Tests/ZeroBackupTests/BackupFormatTests.swift.
  static let contract: Contract = {
    var url = URL(fileURLWithPath: #filePath)
    for _ in 0..<5 { url.deleteLastPathComponent() }
    let data = try? Data(contentsOf: url.appendingPathComponent("contracts/backup-format.json"))
    // A missing or unreadable contract fails every test that reads it, by name.
    return (try? JSONDecoder().decode(Contract.self, from: data ?? Data())) ?? Contract(cases: [], rejects: [])
  }()

  func hex(_ value: String) -> Data {
    var out = Data()
    var index = value.startIndex
    while index < value.endIndex {
      let next = value.index(index, offsetBy: 2)
      out.append(UInt8(value[index..<next], radix: 16) ?? 0)
      index = next
    }
    return out
  }

  func testTheContractIsThere() {
    XCTAssertEqual(Self.contract.cases.count, 4)
    XCTAssertEqual(Self.contract.rejects.count, 9)
  }

  func testDerivesTheReferenceKeyForEveryCase() {
    for item in Self.contract.cases {
      let key = BackupFormat.deriveKey(passphrase: item.openWith, salt: hex(item.saltHex), iterations: item.iterations)
      XCTAssertEqual(key, hex(item.keyHex), item.name)
    }
  }

  func testOpensEveryFileTheReferenceWrote() throws {
    for item in Self.contract.cases {
      let file = try XCTUnwrap(Data(base64Encoded: item.fileBase64))
      let text = String(decoding: try BackupFormat.open(file, passphrase: item.openWith), as: UTF8.self)
      XCTAssertEqual(text, item.plaintext, item.name)
    }
  }

  func testRefusesEveryRejectWithTheReferencesAnswer() throws {
    for reject in Self.contract.rejects {
      let file = try XCTUnwrap(Data(base64Encoded: reject.fileBase64))
      XCTAssertThrowsError(try BackupFormat.open(file, passphrase: reject.passphrase), reject.name) { error in
        XCTAssertEqual((error as? BackupFormatError)?.code, reject.error, reject.name)
      }
    }
  }

  func testWritesTheReferenceHeaderAndWhatItWritesOpensAgain() throws {
    for item in Self.contract.cases {
      let file = try BackupFormat.seal(
        Data(item.plaintext.utf8), key: hex(item.keyHex), salt: hex(item.saltHex), iterations: item.iterations,
        writtenAtMs: item.writtenAtMs, nonce: hex(item.nonceHex))
      XCTAssertEqual(file.prefix(BackupFormat.headerBytes), hex(item.headerHex), item.name)
      XCTAssertEqual(String(decoding: try BackupFormat.open(file, passphrase: item.passphrase), as: UTF8.self), item.plaintext)
      XCTAssertEqual(BackupFormat.writtenAtMs(file), item.writtenAtMs)
    }
  }

  func testEachFileGetsItsOwnNonce() throws {
    let key = Data(count: BackupFormat.keyBytes)
    let salt = BackupFormat.randomSalt()
    let a = try BackupFormat.seal(Data("{}".utf8), key: key, salt: salt, iterations: 1_000, writtenAtMs: 0)
    let b = try BackupFormat.seal(Data("{}".utf8), key: key, salt: salt, iterations: 1_000, writtenAtMs: 0)
    XCTAssertNotEqual(a[38..<50], b[38..<50])
    XCTAssertNil(BackupFormat.writtenAtMs(Data("{}".utf8)))
  }

  // F15 (owner ruling A5, 2026-12-08): every name carries this install's tag, and a write prunes
  // and tidies only its own; another install's backups and untagged (pre-tag) files stay.
  func testTheFolderKeepsTheNewestDaysOfThisInstallAndNothingElseIsTouched() {
    let names = [
      "zero-backup-2026-11-09-a1b2.zbak", "zero-backup-2026-11-11-a1b2.zbak", "zero-backup-2026-11-10-a1b2.zbak",
      "zero-backup-2026-11-08-a1b2.partial", "zero-backup-2026-11-07-a1b2 (1).partial",
      "zero-backup-2026-11-06-a1b2.replaced", "zero-backup-2026-11-11-a1b2 (1).zbak", "holiday.jpg",
      "zero_v6_20261101.json",
    ]
    XCTAssertEqual(
      BackupFiles.toDelete(names, keep: 2, tag: "a1b2"),
      [
        "zero-backup-2026-11-09-a1b2.zbak", "zero-backup-2026-11-08-a1b2.partial",
        "zero-backup-2026-11-07-a1b2 (1).partial", "zero-backup-2026-11-06-a1b2.replaced",
      ])
    XCTAssertEqual(BackupFiles.toDelete(names, keep: 14, tag: "a1b2").count, 3)
    XCTAssertEqual(BackupFiles.toDelete(names, keep: 0, tag: "a1b2").filter(BackupFiles.isBackup).count, 2)
  }

  /// B132 (audit 2026-12-24): with the clock set back, today's file sorts after the files made while
  /// it ran ahead. It was written and deleted in the same run, while the screen said "Backed up".
  func testTheFileJustWrittenIsNeverDeleted() {
    let ahead = (1...7).map { "zero-backup-2027-01-0\($0)-a1b2.zbak" }
    let today = "zero-backup-2026-12-25-a1b2.zbak"
    let deleted = BackupFiles.toDelete(ahead + [today], keep: 7, tag: "a1b2", written: today)
    XCTAssertFalse(deleted.contains(today))
    // Still `keep` files in all: the one that goes is the oldest of the others.
    XCTAssertEqual(deleted, ["zero-backup-2027-01-01-a1b2.zbak"])
    XCTAssertEqual(BackupFiles.toDelete(ahead + [today], keep: 1, tag: "a1b2", written: today), ahead.reversed())
    // With the clock right the file just written is the newest, and nothing changes.
    let names = ["zero-backup-2026-12-23-a1b2.zbak", "zero-backup-2026-12-24-a1b2.zbak", today]
    XCTAssertEqual(
      BackupFiles.toDelete(names, keep: 2, tag: "a1b2", written: today),
      BackupFiles.toDelete(names, keep: 2, tag: "a1b2"))
  }

  func testToDeleteNeverListsABackupWrittenByAnotherInstall() {
    let names = [
      "zero-backup-2026-11-01-c3d4.zbak", "zero-backup-2026-11-02-c3d4.zbak", "zero-backup-2026-11-03-c3d4.partial",
      "zero-backup-2026-11-04-c3d4.replaced", "zero-backup-2026-11-11-a1b2.zbak",
    ]
    XCTAssertEqual(BackupFiles.toDelete(names, keep: 1, tag: "a1b2"), [])
  }

  func testUntaggedFilesFromBeforeTheTagAreNeverDeletedAndDoNotCountAgainstTheDaysKept() {
    let names = [
      "zero-backup-2026-11-01.zbak", "zero-backup-2026-11-02.zbak", "zero-backup-2026-11-03.partial",
      "zero-backup-2026-11-04.replaced", "zero-backup-2026-11-10-a1b2.zbak", "zero-backup-2026-11-11-a1b2.zbak",
    ]
    XCTAssertEqual(BackupFiles.toDelete(names, keep: 2, tag: "a1b2"), [])
    XCTAssertEqual(BackupFiles.toDelete(names, keep: 1, tag: "a1b2"), ["zero-backup-2026-11-10-a1b2.zbak"])
  }

  func testNamesADaysFileWithTheInstallsTag() {
    XCTAssertEqual(BackupFiles.fileName(day: "2026-11-11", tag: "a1b2"), "zero-backup-2026-11-11-a1b2.zbak")
    XCTAssertNil(BackupFiles.fileName(day: "../../x", tag: "a1b2"))
    XCTAssertNil(BackupFiles.fileName(day: "2026-11-11", tag: "../x"))
    XCTAssertNil(BackupFiles.fileName(day: "2026-11-11", tag: ""))
  }

  func testCountsEveryZeroBackupInTheFolderWhoeverWroteIt() {
    for name in ["zero-backup-2026-11-11.zbak", "zero-backup-2026-11-11-a1b2.zbak", "zero-backup-2026-11-11-c3d4.zbak"] {
      XCTAssertTrue(BackupFiles.isBackup(name), name)
    }
    for name in ["zero-backup-2026-11-11-a1b2.partial", "zero-backup-2026-11-11-a1b2 (1).zbak", "holiday.jpg"] {
      XCTAssertFalse(BackupFiles.isBackup(name), name)
    }
  }

  func testANewTagIsFourLowercaseHexCharactersAndTagsDiffer() {
    let tags = (1...20).map { _ in BackupFiles.newTag() }
    for tag in tags { XCTAssertTrue(BackupFiles.isTag(tag), tag) }
    XCTAssertGreaterThan(Set(tags).count, 1)
  }
}
