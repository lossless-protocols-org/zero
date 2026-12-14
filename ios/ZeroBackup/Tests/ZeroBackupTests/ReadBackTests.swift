import Foundation
import XCTest

@testable import ZeroBackup

/// Launch item A-11 (finding F-DATA-06): a backup is read back after it is written. A folder
/// provider or a full disk can cut a file short while the write call returns; the run must then
/// fail instead of Settings saying a backup was made today.
final class ReadBackTests: XCTestCase {
  private var folder: URL!  // Set in setUp, before every test.
  private var url: URL { folder.appendingPathComponent("zero-backup-2026-12-12-a1b2.zbak") }
  private var partial: URL { folder.appendingPathComponent(BackupFiles.partialName(day: "2026-12-12", tag: "a1b2")!) }
  private var names: [String] { (try? FileManager.default.contentsOfDirectory(atPath: folder.path))?.sorted() ?? [] }
  private var file = Data()

  override func setUpWithError() throws {
    folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    file = try BackupFormat.seal(
      Data("{\"exportVersion\":6}".utf8), key: Data(repeating: 7, count: BackupFormat.keyBytes),
      salt: Data(repeating: 1, count: BackupFormat.saltBytes), iterations: BackupFormat.iterations,
      writtenAtMs: 1_797_000_000_000)
  }

  override func tearDownWithError() throws {
    try FileManager.default.removeItem(at: folder)
  }

  /// A folder that keeps only the first `keeps` bytes of what it is given, and says nothing.
  private func shortWrite(keeping keeps: Int) -> (Data, URL) throws -> Void {
    { data, url in try data.prefix(keeps).write(to: url, options: .atomic) }
  }

  func testAFileWrittenWholePasses() throws {
    try BackupFiles.writeChecked(file, to: url, partial: partial)
    XCTAssertEqual(try Data(contentsOf: url), file)
  }

  func testAWriteCutShortFailsTheRun() throws {
    for keeps in [0, 1, BackupFormat.headerBytes, file.count - 1] {
      XCTAssertThrowsError(try BackupFiles.writeChecked(file, to: url, partial: partial, write: shortWrite(keeping: keeps))) { error in
        XCTAssertEqual(error as? BackupReadBackError, .sizeDiffers(inFile: keeps, written: file.count))
      }
    }
  }

  func testALongerFileFails() throws {
    XCTAssertThrowsError(
      try BackupFiles.writeChecked(file, to: url, partial: partial) { data, url in try (data + Data([0])).write(to: url) }
    ) { error in
      XCTAssertEqual(error as? BackupReadBackError, .sizeDiffers(inFile: file.count + 1, written: file.count))
    }
  }

  func testAHeaderThatReadsBackDifferentFails() throws {
    for at in [0, 8, 30, BackupFormat.headerBytes - 1] {
      var other = file
      other[at] = other[at] &+ 1
      XCTAssertThrowsError(try BackupFiles.writeChecked(file, to: url, partial: partial) { _, url in try other.write(to: url) }) {
        error in XCTAssertEqual(error as? BackupReadBackError, .headerDiffers)
      }
    }
  }

  func testAFileThatIsNotThereAfterTheWriteFails() throws {
    XCTAssertThrowsError(try BackupFiles.writeChecked(file, to: url, partial: partial) { _, _ in })
  }

  func testAWriteThatThrowsIsThrownOn() throws {
    struct Full: Error {}
    XCTAssertThrowsError(try BackupFiles.writeChecked(file, to: url, partial: partial) { _, _ in throw Full() }) { error in
      XCTAssertTrue(error is Full)
    }
  }

  // Review finding 2: the day's name never holds a file that was not read back whole.

  func testTheFileIsWrittenUnderItsPartialNameAndOnlyThenTakesTheDaysName() throws {
    var written: [String] = []
    try BackupFiles.writeChecked(file, to: url, partial: partial) { data, target in
      written.append(target.lastPathComponent)
      XCTAssertFalse(FileManager.default.fileExists(atPath: self.url.path))
      try data.write(to: target)
    }
    XCTAssertEqual(written, ["zero-backup-2026-12-12-a1b2.partial"])
    XCTAssertEqual(names, ["zero-backup-2026-12-12-a1b2.zbak"])
    XCTAssertEqual(try Data(contentsOf: url), file)
  }

  func testASecondBackupOfTheDayReplacesTheFirst() throws {
    let earlier = Data("the morning's backup".utf8)
    try earlier.write(to: url)
    try BackupFiles.writeChecked(file, to: url, partial: partial)
    XCTAssertEqual(names, ["zero-backup-2026-12-12-a1b2.zbak"])
    XCTAssertEqual(try Data(contentsOf: url), file)
  }

  func testAWriteCutShortLeavesTheDaysEarlierBackupByteForByteAndNoPartial() throws {
    let earlier = try BackupFormat.seal(
      Data("{\"exportVersion\":6,\"morning\":true}".utf8), key: Data(repeating: 7, count: BackupFormat.keyBytes),
      salt: Data(repeating: 1, count: BackupFormat.saltBytes), iterations: BackupFormat.iterations,
      writtenAtMs: 1_796_000_000_000)
    try earlier.write(to: url)
    for keeps in [0, 1, BackupFormat.headerBytes, file.count - 1] {
      XCTAssertThrowsError(
        try BackupFiles.writeChecked(file, to: url, partial: partial, write: shortWrite(keeping: keeps)))
      XCTAssertEqual(try Data(contentsOf: url), earlier)
      XCTAssertEqual(names, ["zero-backup-2026-12-12-a1b2.zbak"])
    }
  }

  func testAWriteThatThrowsLeavesTheDaysEarlierBackupAndNoPartial() throws {
    struct Full: Error {}
    let earlier = Data("the morning's backup".utf8)
    try earlier.write(to: url)
    XCTAssertThrowsError(
      try BackupFiles.writeChecked(file, to: url, partial: partial) { data, target in
        try data.prefix(10).write(to: target)
        throw Full()
      })
    XCTAssertEqual(try Data(contentsOf: url), earlier)
    XCTAssertEqual(names, ["zero-backup-2026-12-12-a1b2.zbak"])
  }

  func testAPartialLeftByAKilledRunIsNeverABackupAndTheNextWriteClearsIt() throws {
    // A run killed between the write and the move leaves only the partial name.
    try Data("half a file".utf8).write(to: partial)
    let left = partial.lastPathComponent
    XCTAssertFalse(BackupFiles.isBackup(left))  // not counted in the folder, never a file to restore
    XCTAssertEqual(BackupFiles.toDelete([left, "zero-backup-2026-12-11-a1b2.zbak"], keep: 7, tag: "a1b2"), [left])
    XCTAssertEqual(BackupFiles.toDelete([left], keep: 7, tag: "c3d4"), [])  // another install's is not ours to tidy
    try BackupFiles.writeChecked(file, to: url, partial: partial)
    XCTAssertEqual(names, ["zero-backup-2026-12-12-a1b2.zbak"])
    XCTAssertEqual(try Data(contentsOf: url), file)
  }

  func testThePartialNameIsTheDaysNameWithAnotherEnding() {
    XCTAssertEqual(BackupFiles.partialName(day: "2026-12-12", tag: "a1b2"), "zero-backup-2026-12-12-a1b2.partial")
    XCTAssertNil(BackupFiles.partialName(day: "12-12-2026", tag: "a1b2"))
    XCTAssertNil(BackupFiles.partialName(day: "2026-12-12", tag: "A1B2"))
  }
}
