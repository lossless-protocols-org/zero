import CommonCrypto
import Compression
import CryptoKit
import Foundation

/// Why a file could not be opened; `code` is what JS receives (src/data/backup/vault.ts).
public enum BackupFormatError: Error, Equatable {
  case notBackup, newerFormat, wrongPassphrase, damaged

  public var code: String {
    switch self {
    case .notBackup: return "notBackup"
    case .newerFormat: return "newerFormat"
    case .wrongPassphrase: return "wrongPassphrase"
    case .damaged: return "damaged"
    }
  }
}

/// Why a file just written is not the backup that was written (launch item A-11).
public enum BackupReadBackError: Error, Equatable {
  /// The file holds `inFile` bytes; `written` were handed to the write.
  case sizeDiffers(inFile: Int, written: Int)
  case headerDiffers
}

/// The encrypted backup file (3.0, plan P10), exactly as docs/BACKUP_FORMAT.md
/// describes it: compressed JSON sealed with AES-256-GCM (CryptoKit) under a
/// key derived with PBKDF2-HMAC-SHA256 (CommonCrypto), the 50-byte header
/// authenticated with it. Tested against contracts/backup-format.json, which
/// the Android side reads too. Pure: Foundation and the system's crypto only.
public enum BackupFormat {
  static let magic = Data("ZEROBAK".utf8)
  static let version: UInt8 = 1
  static let kdfPBKDF2SHA256: UInt8 = 1
  static let compressionRawDeflate: UInt8 = 1
  public static let headerBytes = 50
  static let tagBytes = 16
  public static let saltBytes = 16
  public static let nonceBytes = 12
  public static let keyBytes = 32
  /// What zero writes: OWASP's current figure for PBKDF2-HMAC-SHA256.
  public static let iterations = 600_000
  static let minIterations = 1_000
  static let maxIterations = 10_000_000
  static let maxInflatedBytes = 256 * 1024 * 1024

  public static func randomBytes(_ count: Int) -> Data {
    var bytes = [UInt8](repeating: 0, count: count)
    // SecRandomCopyBytes fails only without a system random source; there is no fallback to offer.
    precondition(SecRandomCopyBytes(kSecRandomDefault, count, &bytes) == errSecSuccess)
    return Data(bytes)
  }

  public static func randomSalt() -> Data { randomBytes(saltBytes) }

  /// PBKDF2-HMAC-SHA256 over the UTF-8 of the NFC passphrase, 32 bytes.
  public static func deriveKey(passphrase: String, salt: Data, iterations: Int) -> Data {
    let password = Array(passphrase.precomposedStringWithCanonicalMapping.utf8).map { CChar(bitPattern: $0) }
    var out = [UInt8](repeating: 0, count: keyBytes)
    let status = salt.withUnsafeBytes { (saltBytes: UnsafeRawBufferPointer) in
      CCKeyDerivationPBKDF(
        CCPBKDFAlgorithm(kCCPBKDF2), password, password.count,
        saltBytes.bindMemory(to: UInt8.self).baseAddress, salt.count,
        CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(iterations), &out, out.count)
    }
    // Fails only for parameters this file never passes (a zero-length output, an unknown PRF).
    precondition(status == kCCSuccess)
    return Data(out)
  }

  static func header(salt: Data, iterations: Int, writtenAtMs: UInt64, nonce: Data) -> Data {
    var out = magic
    out.append(version)
    out.append(kdfPBKDF2SHA256)
    out.append(contentsOf: withUnsafeBytes(of: UInt32(iterations).bigEndian, Array.init))
    out.append(salt)
    out.append(compressionRawDeflate)
    out.append(contentsOf: withUnsafeBytes(of: writtenAtMs.bigEndian, Array.init))
    out.append(nonce)
    return out
  }

  /// A file: `plaintext` compressed and sealed under `key`, whose salt and iterations the header names.
  public static func seal(
    _ plaintext: Data, key: Data, salt: Data, iterations: Int, writtenAtMs: UInt64,
    nonce: Data = randomBytes(nonceBytes)
  ) throws -> Data {
    precondition(key.count == keyBytes && salt.count == saltBytes && nonce.count == nonceBytes)
    let head = header(salt: salt, iterations: iterations, writtenAtMs: writtenAtMs, nonce: nonce)
    let box = try AES.GCM.seal(
      try process(plaintext, COMPRESSION_STREAM_ENCODE, limit: Int.max),
      using: SymmetricKey(data: key), nonce: try AES.GCM.Nonce(data: nonce), authenticating: head)
    return head + box.ciphertext + box.tag
  }

  /// The JSON inside a file (the order of docs/BACKUP_FORMAT.md "Reading").
  public static func open(_ input: Data, passphrase: String) throws -> Data {
    let file = Data(input)  // indices from 0, whatever slice came in
    guard file.count >= headerBytes + tagBytes, file.prefix(magic.count) == magic else {
      throw BackupFormatError.notBackup
    }
    guard file[7] == version, file[8] == kdfPBKDF2SHA256, file[29] == compressionRawDeflate else {
      throw BackupFormatError.newerFormat
    }
    let iterations = file[9..<13].reduce(0) { ($0 << 8) | Int($1) }
    guard (minIterations...maxIterations).contains(iterations) else {
      throw BackupFormatError.notBackup
    }
    let key = deriveKey(passphrase: passphrase, salt: file[13..<29], iterations: iterations)
    let compressed: Data
    do {
      let box = try AES.GCM.SealedBox(
        nonce: AES.GCM.Nonce(data: file[38..<50]),
        ciphertext: file[headerBytes..<(file.count - tagBytes)],
        tag: file[(file.count - tagBytes)...])
      compressed = try AES.GCM.open(box, using: SymmetricKey(data: key), authenticating: file[0..<headerBytes])
    } catch {
      throw BackupFormatError.wrongPassphrase
    }
    return try process(compressed, COMPRESSION_STREAM_DECODE, limit: maxInflatedBytes)
  }

  /// When the file says it was written; nil when the header is not a zero backup's.
  public static func writtenAtMs(_ input: Data) -> UInt64? {
    let file = Data(input)
    guard file.count >= headerBytes, file.prefix(magic.count) == magic else { return nil }
    return file[30..<38].reduce(0) { ($0 << 8) | UInt64($1) }
  }

  /// Raw DEFLATE both ways (COMPRESSION_ZLIB is RFC 1951 with no header, as Android's `Deflater(nowrap)`).
  static func process(_ input: Data, _ operation: compression_stream_operation, limit: Int) throws -> Data {
    let bufferSize = 64 * 1024
    let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: bufferSize)
    defer { buffer.deallocate() }
    let stream = UnsafeMutablePointer<compression_stream>.allocate(capacity: 1)
    defer { stream.deallocate() }
    guard compression_stream_init(stream, operation, COMPRESSION_ZLIB) == COMPRESSION_STATUS_OK else {
      throw BackupFormatError.damaged
    }
    defer { compression_stream_destroy(stream) }
    var out = Data()
    try input.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
      stream.pointee.src_ptr = UnsafePointer(raw.bindMemory(to: UInt8.self).baseAddress ?? UnsafePointer(buffer))
      stream.pointee.src_size = input.count
      let flags = Int32(COMPRESSION_STREAM_FINALIZE.rawValue)
      while true {
        stream.pointee.dst_ptr = buffer
        stream.pointee.dst_size = bufferSize
        let status = compression_stream_process(stream, flags)
        let produced = bufferSize - stream.pointee.dst_size
        out.append(buffer, count: produced)
        guard out.count <= limit else { throw BackupFormatError.damaged }
        switch status {
        case COMPRESSION_STATUS_END:
          return
        case COMPRESSION_STATUS_OK where produced > 0 || stream.pointee.src_size > 0:
          continue
        default:
          // An error, or no progress with nothing left to read: the stream ended early.
          throw BackupFormatError.damaged
        }
      }
    }
    return out
  }
}

/// Which files in the backup folder are zero's, and which to delete after a
/// write (docs/BACKUP_FORMAT.md, "Files in the folder"); Android's BackupFiles.kt.
///
/// Every name carries this install's tag (`zero-backup-2026-12-08-a1b2.zbak`;
/// F15, owner ruling A5): a write replaces, prunes and tidies only its own
/// files, so another install's backups in the same folder, and the untagged
/// files written before the tag, are never deleted or overwritten.
public enum BackupFiles {
  static let prefix = "zero-backup-"

  static func isDay(_ day: String) -> Bool {
    let parts = day.split(separator: "-", omittingEmptySubsequences: false)
    return parts.count == 3 && [4, 2, 2] == parts.map(\.count)
      && parts.allSatisfy { $0.allSatisfy { $0.isASCII && $0.isNumber } }
  }

  /// What Settings calls the backup folder. The top level of iCloud Drive and of "On My iPhone"
  /// carry Apple's own names on disk ("com~apple~CloudDocs"), which say nothing to a person: they
  /// are empty here, and the screen then shows only the place (AutoBackupScreen).
  public static func folderName(_ folder: URL) -> String {
    let name = folder.lastPathComponent
    return ["com~apple~CloudDocs", "File Provider Storage"].contains(name) ? "" : name
  }

  /// Four lowercase hex characters.
  public static func isTag(_ tag: String) -> Bool {
    tag.count == 4 && tag.allSatisfy { ("0"..."9").contains($0) || ("a"..."f").contains($0) }
  }

  /// Writes `file` as the backup at `url`, by way of `partial` beside it (launch item A-11, review
  /// finding 2; Android's BackupFolder.write): the bytes go to `partial`, are read back, and only a
  /// file with as many bytes and the same header takes the day's name. A folder provider or a full
  /// disk can cut a file short while the write call returns; the run must fail then, not at the
  /// restore that needs the file, and the day's earlier backup must still be there under its name.
  /// On any failure only `partial` is removed. A partial a killed run left is overwritten here, and
  /// is never a backup to the listing (`isBackup`) and always in `toDelete`.
  /// `write` is the write itself, replaced in tests by one that cuts the file short.
  public static func writeChecked(
    _ file: Data, to url: URL, partial: URL,
    write: (Data, URL) throws -> Void = { try $0.write(to: $1) }
  ) throws {
    let files = FileManager.default
    do {
      try write(file, partial)
      try checkWritten(file, at: partial)
      if files.fileExists(atPath: url.path) {
        // Same folder, so the same volume, which replaceItemAt needs; the earlier file is not lost
        // if it fails. The new file's own dates are kept: it is a new backup, not an edit.
        _ = try files.replaceItemAt(url, withItemAt: partial, options: .usingNewMetadataOnly)
      } else {
        try files.moveItem(at: partial, to: url)
      }
    } catch {
      try? files.removeItem(at: partial)
      throw error
    }
  }

  /// Throws unless the file at `url` has as many bytes as `expected` and the same header.
  static func checkWritten(_ expected: Data, at url: URL) throws {
    let handle = try FileHandle(forReadingFrom: url)
    defer { try? handle.close() }
    let headBytes = min(BackupFormat.headerBytes, expected.count)
    let head = try handle.read(upToCount: headBytes) ?? Data()
    let size = Int(try handle.seekToEnd())
    guard size == expected.count else { throw BackupReadBackError.sizeDiffers(inFile: size, written: expected.count) }
    guard head == expected.prefix(headBytes) else { throw BackupReadBackError.headerDiffers }
  }

  /// A new install tag: four lowercase hex characters.
  public static func newTag() -> String { String(format: "%04x", UInt16.random(in: .min ... .max)) }

  /// The install's tag kept in the file at `url` (F15, owner ruling A5), made and stored when
  /// there is none. The file is kept out of iCloud and computer backups, so a phone restored or
  /// migrated from another's backup makes its own tag, as Android does (data_extraction_rules.xml).
  ///
  /// Throws, so the write fails with a reason JS logs, when a stored tag cannot be read (it is
  /// never replaced) or a new one cannot be stored: a tag used once and forgotten would leave this
  /// install's earlier files unpruned for good. A file that reads but holds no tag is replaced, as
  /// on Android: there is no tag in it to keep.
  public static func installTag(at url: URL) throws -> String {
    do {
      let data = try Data(contentsOf: url)
      if let kept = String(data: data, encoding: .utf8), isTag(kept) {
        // A tag stored before it was excluded is excluded now.
        try excludeFromBackup(url)
        return kept
      }
    } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
      // No tag yet: this install makes one below.
    }
    let tag = newTag()
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try Data(tag.utf8).write(to: url, options: .atomic)
    try excludeFromBackup(url)
    return tag
  }

  private static func excludeFromBackup(_ url: URL) throws {
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    var target = url
    try target.setResourceValues(values)
  }

  /// "zero-backup-<day>-<tag><suffix>" of this install, or nil when the name is not one.
  static func ownDay(_ name: String, tag: String, suffix: String) -> String? {
    let ending = "-\(tag)\(suffix)"
    guard name.hasPrefix(prefix), name.hasSuffix(ending), name.count >= prefix.count + ending.count else { return nil }
    let day = String(name.dropFirst(prefix.count).dropLast(ending.count))
    return isDay(day) ? day : nil
  }

  public static func fileName(day: String, tag: String) -> String? {
    isDay(day) && isTag(tag) ? "\(prefix)\(day)-\(tag).zbak" : nil
  }

  /// The name a day's backup is written under before it has been read back (Android's partialName).
  public static func partialName(day: String, tag: String) -> String? {
    isDay(day) && isTag(tag) ? "\(prefix)\(day)-\(tag).partial" : nil
  }

  /// Any zero backup in the folder, whoever wrote it: tagged, or untagged from before the tag.
  public static func isBackup(_ name: String) -> Bool {
    guard name.hasPrefix(prefix), name.hasSuffix(".zbak") else { return false }
    let stem = String(name.dropFirst(prefix.count).dropLast(".zbak".count))
    if isDay(stem) { return true }
    let tagged = stem.split(separator: "-", omittingEmptySubsequences: false)
    return tagged.count == 4 && isTag(String(tagged[3])) && isDay(tagged[0..<3].joined(separator: "-"))
  }

  /// What an interrupted write of this install can leave: a partial or a set-aside old file, " (1)" copies included.
  static func isLeftover(_ name: String, tag: String) -> Bool {
    [".partial", ".replaced"].contains { suffix in
      guard name.hasSuffix(suffix) else { return false }
      let stem = String(name.dropLast(suffix.count))
      let plain = stem.replacingOccurrences(of: #" \(\d+\)$"#, with: "", options: .regularExpression)
      return ownDay(plain + suffix, tag: tag, suffix: suffix) != nil
    }
  }

  /// Every backup of this install but the newest `keep` (at least one stays), and anything an
  /// interrupted write of this install left. Other installs' files and untagged ones never.
  /// `written`, the file this run has just written, always stays and counts as one of the `keep`,
  /// whatever the day in its name: after the clock is set back it sorts behind the files made
  /// while the clock ran ahead, and was deleted by the run that wrote it (B132).
  public static func toDelete(_ names: [String], keep: Int, tag: String, written: String? = nil) -> [String] {
    let backups = names.filter { ownDay($0, tag: tag, suffix: ".zbak") != nil }.sorted(by: >)
    let others = backups.filter { $0 != written }
    let kept = max(1, keep) - (others.count < backups.count ? 1 : 0)
    return Array(others.dropFirst(kept)) + names.filter { isLeftover($0, tag: tag) }
  }
}
