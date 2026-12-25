package com.anotherwhy.zero.backup

import java.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * The encrypted backup format, Android side (3.0, plan P10), against the
 * vectors Node's crypto wrote (contracts/backup-format.json; the iOS side
 * reads the same file): every case opens, every reject is refused with the
 * same answer, and a file this side writes carries the reference header and
 * opens again.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class BackupFormatTest {
  private val contract: JSONObject by lazy {
    val stream = checkNotNull(javaClass.classLoader?.getResourceAsStream("backup-format.json")) {
      "backup-format.json missing from contracts/ (android/app/build.gradle test resources)"
    }
    JSONObject(stream.bufferedReader(Charsets.UTF_8).use { it.readText() })
  }

  private fun objects(name: String): List<JSONObject> {
    val array: JSONArray = contract.getJSONArray(name)
    return (0 until array.length()).map(array::getJSONObject)
  }

  private fun hex(value: String): ByteArray = ByteArray(value.length / 2) { value.substring(it * 2, it * 2 + 2).toInt(16).toByte() }

  private fun bytes(base64: String): ByteArray = Base64.getDecoder().decode(base64)

  @Test
  fun `derives the reference key for every case, NFC and 600,000 iterations included`() {
    for (case in objects("cases")) {
      val key = BackupFormat.deriveKey(case.getString("openWith"), hex(case.getString("saltHex")), case.getInt("iterations"))
      assertArrayEquals(case.getString("name"), hex(case.getString("keyHex")), key)
    }
  }

  @Test
  fun `opens every file the reference wrote`() {
    for (case in objects("cases")) {
      val text = BackupFormat.open(bytes(case.getString("fileBase64")), case.getString("openWith")).toString(Charsets.UTF_8)
      assertEquals(case.getString("name"), case.getString("plaintext"), text)
    }
  }

  @Test
  fun `refuses every reject with the reference's answer`() {
    for (reject in objects("rejects")) {
      try {
        BackupFormat.open(bytes(reject.getString("fileBase64")), reject.getString("passphrase"))
        fail("${reject.getString("name")} opened")
      } catch (e: BackupFormatException) {
        assertEquals(reject.getString("name"), reject.getString("error"), e.code)
      }
    }
  }

  @Test
  fun `writes the reference header, and what it writes opens again`() {
    for (case in objects("cases")) {
      val salt = hex(case.getString("saltHex"))
      val file =
          BackupFormat.seal(
              case.getString("plaintext").toByteArray(Charsets.UTF_8),
              hex(case.getString("keyHex")),
              salt,
              case.getInt("iterations"),
              case.getLong("writtenAtMs"),
              hex(case.getString("nonceHex")),
          )
      assertArrayEquals(case.getString("name"), hex(case.getString("headerHex")), file.copyOfRange(0, BackupFormat.HEADER_BYTES))
      assertEquals(case.getString("plaintext"), BackupFormat.open(file, case.getString("passphrase")).toString(Charsets.UTF_8))
      assertEquals(case.getLong("writtenAtMs"), BackupFormat.writtenAtMs(file))
    }
  }

  @Test
  fun `each file gets its own nonce and salt`() {
    val key = ByteArray(BackupFormat.KEY_BYTES)
    val salt = BackupFormat.randomSalt()
    val a = BackupFormat.seal("{}".toByteArray(), key, salt, 1_000, 0)
    val b = BackupFormat.seal("{}".toByteArray(), key, salt, 1_000, 0)
    assertEquals(false, a.copyOfRange(38, 50).contentEquals(b.copyOfRange(38, 50)))
    assertEquals(false, BackupFormat.randomSalt().contentEquals(BackupFormat.randomSalt()))
    assertNull(BackupFormat.writtenAtMs("{}".toByteArray()))
  }
}

/**
 * Which files the folder keeps after a write (docs/BACKUP_FORMAT.md, "Files in the folder").
 * F15 (owner ruling A5, 2026-12-08): every name carries this install's tag, and a write prunes,
 * replaces and tidies only its own; another install's backups and untagged (pre-tag) files stay.
 */
class BackupFilesTest {
  private val tag = "a1b2"

  @Test
  fun `keeps the newest days of this install, removes its partial files, never touches anything else`() {
    val names =
        listOf(
            "zero-backup-2026-11-09-a1b2.zbak",
            "zero-backup-2026-11-11-a1b2.zbak",
            "zero-backup-2026-11-10-a1b2.zbak",
            "zero-backup-2026-11-08-a1b2.partial",
            "zero-backup-2026-11-07-a1b2 (1).partial",
            "zero-backup-2026-11-06-a1b2.replaced",
            "zero-backup-2026-11-11-a1b2 (1).zbak",
            "holiday.jpg",
            "zero_v6_20261101.json",
        )
    assertEquals(
        listOf(
            "zero-backup-2026-11-09-a1b2.zbak",
            "zero-backup-2026-11-08-a1b2.partial",
            "zero-backup-2026-11-07-a1b2 (1).partial",
            "zero-backup-2026-11-06-a1b2.replaced",
        ),
        BackupFiles.toDelete(names, 2, tag))
    assertEquals(3, BackupFiles.toDelete(names, 14, tag).size)
    // Never everything: at least the newest stays, whatever `keep` says.
    assertEquals(2, BackupFiles.toDelete(names, 0, tag).count(BackupFiles::isBackup))
  }

  /**
   * B132 (audit 2026-12-24): with the clock set back, today's file sorts after the files made while
   * it ran ahead. It was written and deleted in the same run, while the screen said "Backed up".
   */
  @Test
  fun `the file just written is never deleted`() {
    val ahead = (1..7).map { "zero-backup-2027-01-0$it-a1b2.zbak" }
    val today = "zero-backup-2026-12-25-a1b2.zbak"
    // Still `keep` files in all: the one that goes is the oldest of the others.
    assertEquals(listOf("zero-backup-2027-01-01-a1b2.zbak"), BackupFiles.toDelete(ahead + today, 7, "a1b2", today))
    assertEquals(ahead.reversed(), BackupFiles.toDelete(ahead + today, 1, "a1b2", today))
    // With the clock right the file just written is the newest, and nothing changes.
    val names = listOf("zero-backup-2026-12-23-a1b2.zbak", "zero-backup-2026-12-24-a1b2.zbak", today)
    assertEquals(BackupFiles.toDelete(names, 2, "a1b2"), BackupFiles.toDelete(names, 2, "a1b2", today))
  }

  @Test
  fun `toDelete never lists a backup written by another install`() {
    val names =
        listOf(
            "zero-backup-2026-11-01-c3d4.zbak",
            "zero-backup-2026-11-02-c3d4.zbak",
            "zero-backup-2026-11-03-c3d4.partial",
            "zero-backup-2026-11-04-c3d4.replaced",
            "zero-backup-2026-11-11-a1b2.zbak",
        )
    assertEquals(emptyList<String>(), BackupFiles.toDelete(names, 1, tag))
  }

  @Test
  fun `untagged files from before the tag are never deleted and do not count against the days kept`() {
    val names =
        listOf(
            "zero-backup-2026-11-01.zbak",
            "zero-backup-2026-11-02.zbak",
            "zero-backup-2026-11-03.partial",
            "zero-backup-2026-11-04.replaced",
            "zero-backup-2026-11-10-a1b2.zbak",
            "zero-backup-2026-11-11-a1b2.zbak",
        )
    assertEquals(emptyList<String>(), BackupFiles.toDelete(names, 2, tag))
    assertEquals(listOf("zero-backup-2026-11-10-a1b2.zbak"), BackupFiles.toDelete(names, 1, tag))
  }

  @Test
  fun `names a day's file and its partial with the install's tag`() {
    assertEquals("zero-backup-2026-11-11-a1b2.zbak", BackupFiles.fileName("2026-11-11", tag))
    assertEquals("zero-backup-2026-11-11-a1b2.partial", BackupFiles.partialName("2026-11-11", tag))
    assertEquals("zero-backup-2026-11-11-a1b2.replaced", BackupFiles.replacedName("2026-11-11", tag))
    for ((day, badTag) in listOf("../../x" to tag, "2026-11-11" to "../x", "2026-11-11" to "")) {
      try {
        BackupFiles.fileName(day, badTag)
        fail("a path was accepted as a day or a tag: $day $badTag")
      } catch (e: IllegalArgumentException) {
        // refused
      }
    }
  }

  @Test
  fun `counts every zero backup in the folder, whoever wrote it`() {
    for (name in listOf("zero-backup-2026-11-11.zbak", "zero-backup-2026-11-11-a1b2.zbak", "zero-backup-2026-11-11-c3d4.zbak")) {
      assertEquals(name, true, BackupFiles.isBackup(name))
    }
    for (name in listOf("zero-backup-2026-11-11-a1b2.partial", "zero-backup-2026-11-11-a1b2 (1).zbak", "holiday.jpg")) {
      assertEquals(name, false, BackupFiles.isBackup(name))
    }
  }

  @Test
  fun `a new tag is four lowercase hex characters, and tags differ`() {
    val tags = (1..20).map { BackupFiles.newTag() }
    for (t in tags) {
      assertEquals(t, true, BackupFiles.isTag(t))
    }
    assertEquals(true, tags.toSet().size > 1)
  }

  @Test
  fun `keeps a stored tag, and stores a new one only when there is none`() {
    assertEquals(tag, BackupFiles.installTag(tag) { fail("a kept tag was replaced"); false })
    var stored: String? = null
    val made = BackupFiles.installTag(null) { stored = it; true }
    assertEquals(stored, made)
  }

  @Test
  fun `a new tag that cannot be stored fails the write instead of being used and forgotten`() {
    try {
      BackupFiles.installTag(null) { false }
      fail("an unsaved tag was used")
    } catch (e: java.io.IOException) {
      // the write fails, and the JS side logs it
    }
  }
}
