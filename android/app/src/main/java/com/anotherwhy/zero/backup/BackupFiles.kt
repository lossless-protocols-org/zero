package com.anotherwhy.zero.backup

import java.io.IOException
import java.security.SecureRandom

/**
 * Which files in the backup folder are zero's, and which of them to delete
 * after a write (docs/BACKUP_FORMAT.md, "Files in the folder"). Pure, so both
 * the rules and the iOS twin's are tested on names alone.
 *
 * Every name carries this install's tag (`zero-backup-2026-12-08-a1b2.zbak`;
 * F15, owner ruling A5): a write replaces, prunes and tidies only its own
 * files, so another install's backups in the same folder, and the untagged
 * files written before the tag, are never deleted or overwritten.
 */
object BackupFiles {
  private const val DAY = """\d{4}-\d{2}-\d{2}"""
  private const val TAG = "[0-9a-f]{4}"
  /** Any zero backup, whoever wrote it: tagged, or untagged from before the tag. */
  private val BACKUP = Regex("""^zero-backup-$DAY(-$TAG)?\.zbak$""")
  private val random = SecureRandom()

  private fun own(tag: String) = Regex("""^zero-backup-$DAY-${Regex.escape(tag)}\.zbak$""")

  /** What a write of this install leaves only if it was cut short: its partial or the day's old file set aside, " (1)" copies included. */
  private fun leftover(tag: String) = Regex("""^zero-backup-$DAY-${Regex.escape(tag)}( \(\d+\))?\.(partial|replaced)$""")

  fun isTag(tag: String): Boolean = Regex("^$TAG$").matches(tag)

  /** A new install tag: four lowercase hex characters. */
  fun newTag(): String = "%04x".format(random.nextInt(0x10000))

  /**
   * The install's tag: the `kept` one, or a new one once `save` has stored it (F15, owner ruling A5).
   * A tag that could not be stored would be forgotten by the next write, which would then neither
   * replace nor prune this one's files, so the write fails instead (the JS side logs it).
   */
  fun installTag(kept: String?, save: (String) -> Boolean): String {
    kept?.takeIf(::isTag)?.let {
      return it
    }
    val tag = newTag()
    if (!save(tag)) {
      throw IOException("the install tag could not be saved")
    }
    return tag
  }

  fun fileName(day: String, tag: String): String {
    require(Regex("^$DAY$").matches(day)) { "day must be YYYY-MM-DD" }
    require(isTag(tag)) { "tag must be four lowercase hex characters" }
    return "zero-backup-$day-$tag.zbak"
  }

  fun partialName(day: String, tag: String): String = fileName(day, tag).removeSuffix(".zbak") + ".partial"

  fun replacedName(day: String, tag: String): String = fileName(day, tag).removeSuffix(".zbak") + ".replaced"

  /** Any zero backup in the folder (the count the screen shows; a restore lists every one). */
  fun isBackup(name: String): Boolean = BACKUP.matches(name)

  /**
   * After a successful write: every backup of this install but the newest
   * `keep` (by the day in its name), and anything an earlier write of this
   * install left when it did not finish. Another install's files, untagged
   * files and names that are not zero's are never in the list.
   *
   * `written`, the file this run has just written, always stays and counts as one of the `keep`,
   * whatever the day in its name: after the clock is set back it sorts behind the files made
   * while the clock ran ahead, and was deleted by the run that wrote it (B132).
   */
  fun toDelete(names: Collection<String>, keep: Int, tag: String, written: String? = null): List<String> {
    val backups = names.filter(own(tag)::matches).sortedDescending()
    val others = backups.filter { it != written }
    val kept = maxOf(1, keep) - (if (others.size < backups.size) 1 else 0)
    return others.drop(kept) + names.filter(leftover(tag)::matches)
  }
}
