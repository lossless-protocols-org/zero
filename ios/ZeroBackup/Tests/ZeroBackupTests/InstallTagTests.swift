import Foundation
import XCTest

@testable import ZeroBackup

/// The install tag's file (F15, owner ruling A5; review fix P4-2). The tag must stay with this
/// install only: kept out of iCloud and computer backups, so a phone restored or migrated from
/// another's backup makes its own (Android keeps it out the same way, data_extraction_rules.xml).
/// A tag that is there but cannot be read is never replaced, and a new one that cannot be stored
/// is never used: either would leave this install's earlier files unpruned for good.
final class InstallTagTests: XCTestCase {
  private var folder: URL!  // Set in setUp, before every test.
  private var tagURL: URL { folder.appendingPathComponent("zero-backup-install-tag") }

  override func setUpWithError() throws {
    folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  }

  override func tearDownWithError() throws {
    try? FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: folder.path)
    try? FileManager.default.setAttributes([.posixPermissions: 0o644], ofItemAtPath: tagURL.path)
    try FileManager.default.removeItem(at: folder)
  }

  private func excluded(_ url: URL) throws -> Bool {
    try url.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup == true
  }

  func testMakesATagOnceAndKeepsIt() throws {
    let made = try BackupFiles.installTag(at: tagURL)
    XCTAssertTrue(BackupFiles.isTag(made))
    XCTAssertEqual(try BackupFiles.installTag(at: tagURL), made)
  }

  func testTheTagFileIsKeptOutOfDeviceBackups() throws {
    _ = try BackupFiles.installTag(at: tagURL)
    XCTAssertTrue(try excluded(tagURL))
  }

  func testATagKeptBeforeTheExclusionIsExcludedOnItsNextRead() throws {
    try Data("a1b2".utf8).write(to: tagURL)
    XCTAssertEqual(try BackupFiles.installTag(at: tagURL), "a1b2")
    XCTAssertTrue(try excluded(tagURL))
  }

  func testATagThatCannotBeReadIsNeverReplaced() throws {
    try Data("a1b2".utf8).write(to: tagURL)
    try FileManager.default.setAttributes([.posixPermissions: 0o000], ofItemAtPath: tagURL.path)
    XCTAssertThrowsError(try BackupFiles.installTag(at: tagURL))
    try FileManager.default.setAttributes([.posixPermissions: 0o644], ofItemAtPath: tagURL.path)
    XCTAssertEqual(try String(contentsOf: tagURL, encoding: .utf8), "a1b2")
  }

  func testANewTagThatCannotBeStoredFailsInsteadOfBeingUsed() throws {
    try FileManager.default.setAttributes([.posixPermissions: 0o555], ofItemAtPath: folder.path)
    XCTAssertThrowsError(try BackupFiles.installTag(at: tagURL))
  }
}
