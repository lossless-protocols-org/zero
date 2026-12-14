package com.anotherwhy.zero.backup

import java.io.ByteArrayInputStream
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Launch item A-11 (finding F-DATA-06): a backup is read back after it is written. A folder
 * provider or a full disk can cut a file short while the write call returns; the run must then
 * fail instead of Settings saying a backup was made today.
 */
class BackupReadBackTest {
  /** A folder that keeps only the first `keeps` bytes of what it is given, and says nothing. */
  private class ShortWriteFolder(private val keeps: Int) {
    private var kept = ByteArray(0)

    fun write(bytes: ByteArray) {
      kept = bytes.copyOf(minOf(keeps, bytes.size))
    }

    fun read() = ByteArrayInputStream(kept)
  }

  private val file: ByteArray =
      BackupFormat.seal(
          "{\"exportVersion\":6}".toByteArray(),
          ByteArray(32) { 7 },
          ByteArray(16) { 1 },
          BackupFormat.ITERATIONS,
          1_797_000_000_000,
      )

  @Test
  fun aFileReadBackWholePasses() {
    BackupFormat.checkWritten(file, ByteArrayInputStream(file))
  }

  @Test
  fun aWriteCutShortFailsTheRun() {
    for (keeps in listOf(0, 1, BackupFormat.HEADER_BYTES, file.size - 1)) {
      val folder = ShortWriteFolder(keeps)
      folder.write(file)
      val error = assertThrows(IOException::class.java) { BackupFormat.checkWritten(file, folder.read()) }
      assertEquals("the backup does not read back whole: $keeps of ${file.size} bytes are in the file", error.message)
    }
  }

  @Test
  fun aLongerFileFails() {
    assertThrows(IOException::class.java) { BackupFormat.checkWritten(file, ByteArrayInputStream(file + byteArrayOf(0))) }
  }

  @Test
  fun aHeaderThatReadsBackDifferentFails() {
    for (at in listOf(0, 8, 30, BackupFormat.HEADER_BYTES - 1)) {
      val other = file.copyOf().also { it[at] = (it[at] + 1).toByte() }
      val error = assertThrows(IOException::class.java) { BackupFormat.checkWritten(file, ByteArrayInputStream(other)) }
      assertTrue(error.message.orEmpty().contains("header"))
    }
  }

  @Test
  fun aStreamThatHandsOverAFewBytesAtATimeIsReadToItsEnd() {
    val slow =
        object : ByteArrayInputStream(file) {
          override fun read(b: ByteArray, off: Int, len: Int): Int = super.read(b, off, minOf(len, 7))
        }
    BackupFormat.checkWritten(file, slow)
  }

  /** Review finding 2: what a killed run leaves is never a backup, and the next write tidies it. */
  @Test
  fun aPartialLeftByAKilledRunIsNeverABackupAndIsTidied() {
    val left = BackupFiles.partialName("2026-12-12", "a1b2")
    assertEquals("zero-backup-2026-12-12-a1b2.partial", left)
    assertTrue(!BackupFiles.isBackup(left))
    assertEquals(listOf(left), BackupFiles.toDelete(listOf(left, "zero-backup-2026-12-11-a1b2.zbak"), 7, "a1b2"))
    assertEquals(emptyList<String>(), BackupFiles.toDelete(listOf(left), 7, "c3d4"))
  }
}
