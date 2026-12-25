import Foundation
import XCTest

@testable import ZeroBackup

/// Launch item A-11 (seen on the iPhone 16, 2026-12-23): the top level of iCloud Drive, or of "On My
/// iPhone", can be picked as the backup folder. Its name on disk is Apple's own and means nothing to
/// a person, so Settings says only where it is ("iCloud Drive").
final class FolderNameTests: XCTestCase {
  func testAFolderThePersonNamedKeepsItsName() {
    XCTAssertEqual(name("/private/var/mobile/Library/Mobile Documents/com~apple~CloudDocs/zero backups"), "zero backups")
  }

  func testTheTopOfICloudDriveHasNoNameOfItsOwn() {
    XCTAssertEqual(name("/private/var/mobile/Library/Mobile Documents/com~apple~CloudDocs"), "")
  }

  func testTheTopOfOnMyIPhoneHasNoNameOfItsOwn() {
    XCTAssertEqual(name("/private/var/mobile/Containers/Shared/AppGroup/0A1B/File Provider Storage"), "")
  }

  private func name(_ path: String) -> String {
    BackupFiles.folderName(URL(fileURLWithPath: path, isDirectory: true))
  }
}
