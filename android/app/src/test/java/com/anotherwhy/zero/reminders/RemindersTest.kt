package com.anotherwhy.zero.reminders

import android.app.AlarmManager
import android.app.Application
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import java.util.Calendar
import java.util.TimeZone
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * Reminders, Android side (3.0, plan P9): what JS sends replaces what was
 * pending (alarms and the stored list), only what is still ahead is kept, a
 * fired alarm posts its notification once, and a restart arms the stored
 * list again without JS.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RemindersTest {
  private val app: Application = RuntimeEnvironment.getApplication()
  private val context: Context = app
  private val alarms = shadowOf(app.getSystemService(AlarmManager::class.java))
  private val notifications = shadowOf(app.getSystemService(NotificationManager::class.java))
  private val later = System.currentTimeMillis() + 3_600_000

  private fun json(vararg reminders: Reminder): String =
      reminders.joinToString(",", "[", "]") { it.toJson().toString() }

  @Test
  fun `parses what JS sends and leaves out what is not a reminder`() {
    val list = Reminder.listFrom("""[{"id":"r:1","title":"Rent","body":"Due tomorrow","fireAtMs":5},{"id":2}]""")
    assertEquals(listOf(Reminder("r:1", "Rent", "Due tomorrow", 5)), list)
  }

  @Test
  fun `a new list replaces the old one, alarms and all, and the past is dropped`() {
    Reminders.replaceAll(context, Reminder.listFrom(json(Reminder("a", "Rent", "Due tomorrow", later))))
    assertEquals(1, alarms.scheduledAlarms.size)
    Reminders.replaceAll(
        context,
        listOf(Reminder("b", "Gym", "Due today", later + 1), Reminder("old", "Past", "Due today", 1)),
    )
    assertEquals(listOf("b"), Reminders.stored(context).map { it.id })
    assertEquals(1, alarms.scheduledAlarms.size)
    Reminders.replaceAll(context, emptyList())
    assertEquals(0, alarms.scheduledAlarms.size)
    assertTrue(Reminders.stored(context).isEmpty())
  }

  @Test
  fun `a fired alarm shows its notification once, and only while it is still pending`() {
    shadowOf(app).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
    Reminders.replaceAll(context, listOf(Reminder("a", "Rent", "Due tomorrow", later)))
    ReminderReceiver().onReceive(context, Intent().putExtra(Reminders.EXTRA_ID, "a"))
    assertEquals(1, notifications.allNotifications.size)
    assertEquals("Rent", shadowOf(notifications.allNotifications[0]).contentTitle)
    ReminderReceiver().onReceive(context, Intent().putExtra(Reminders.EXTRA_ID, "a"))
    assertEquals(1, notifications.allNotifications.size)
    assertTrue(Reminders.stored(context).isEmpty())
  }

  @Test
  fun `a restart arms the stored reminders again, without JS`() {
    Reminders.replaceAll(context, listOf(Reminder("a", "Rent", "Due tomorrow", later)))
    alarms.scheduledAlarms.toList().forEach { alarm -> alarm.operation?.let { app.getSystemService(AlarmManager::class.java).cancel(it) } }
    assertEquals(0, alarms.scheduledAlarms.size)
    RearmReceiver().onReceive(context, Intent(Intent.ACTION_BOOT_COMPLETED))
    assertEquals(1, alarms.scheduledAlarms.size)
    assertEquals(later, alarms.scheduledAlarms[0].triggerAtTime)
  }

  @Test
  fun `one due while the phone was off fires at boot, one a day late is dropped`() {
    val now = System.currentTimeMillis()
    Reminders.replaceAll(context, listOf(Reminder("soon", "Rent", "Due today", now + 1_000)))
    // The phone was off past its time: what is stored now is in the past.
    val prefs = context.getSharedPreferences("zero_reminders", Context.MODE_PRIVATE)
    val past = Reminder("missed", "Rent", "Due today", now - 60_000)
    val stale = Reminder("stale", "Gym", "Due today", now - 2 * 24 * 60 * 60 * 1000L)
    prefs.edit().putString("pending", "[${past.toJson()},${stale.toJson()}]").apply()
    RearmReceiver().onReceive(context, Intent(Intent.ACTION_BOOT_COMPLETED))
    assertEquals(listOf("missed"), Reminders.stored(context).map { it.id })
  }

  // Launch item E-06 (owner decision 10): a reminder fires at the same LOCAL wall-clock time
  // after the phone changes time zone, as the iOS calendar trigger does.

  private val startZone: TimeZone = TimeZone.getDefault()

  @After
  fun restoreZone() {
    TimeZone.setDefault(startZone)
  }

  /** 09:00 three days from now, on the wall clock of `zone`. */
  private fun nineIn(zone: String, daysAhead: Int = 3): Long =
      Calendar.getInstance(TimeZone.getTimeZone(zone)).run {
        add(Calendar.DAY_OF_MONTH, daysAhead)
        set(Calendar.HOUR_OF_DAY, 9)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
        timeInMillis
      }

  /** The same calendar day and 09:00 as `instant` reads in `from`, on the wall clock of `to`. */
  private fun sameWallClock(instant: Long, from: String, to: String): Long {
    val then = Calendar.getInstance(TimeZone.getTimeZone(from)).apply { timeInMillis = instant }
    return Calendar.getInstance(TimeZone.getTimeZone(to)).run {
      clear()
      set(then.get(Calendar.YEAR), then.get(Calendar.MONTH), then.get(Calendar.DAY_OF_MONTH), 9, 0, 0)
      timeInMillis
    }
  }

  @Test
  fun `after a time zone change the alarm moves to the same wall-clock time in the new zone`() {
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))
    val planned = nineIn("Asia/Kolkata")
    Reminders.replaceAll(context, listOf(Reminder("a", "Rent", "Due tomorrow", planned)))
    assertEquals(planned, alarms.scheduledAlarms[0].triggerAtTime)

    TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"))
    RearmReceiver().onReceive(context, Intent(Intent.ACTION_TIMEZONE_CHANGED))

    val expected = sameWallClock(planned, "Asia/Kolkata", "America/New_York")
    assertTrue("09:00 in New York is hours after 09:00 in Kolkata", expected - planned > 9 * 3_600_000L)
    assertEquals(1, alarms.scheduledAlarms.size)
    assertEquals(expected, alarms.scheduledAlarms[0].triggerAtTime)
    assertEquals(listOf(expected), Reminders.stored(context).map { it.fireAtMs })
  }

  @Test
  fun `moving east brings the alarm earlier, and back again restores it`() {
    TimeZone.setDefault(TimeZone.getTimeZone("Europe/London"))
    val planned = nineIn("Europe/London")
    Reminders.replaceAll(context, listOf(Reminder("a", "Rent", "Due tomorrow", planned)))
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Tokyo"))
    RearmReceiver().onReceive(context, Intent(Intent.ACTION_TIMEZONE_CHANGED))
    assertEquals(sameWallClock(planned, "Europe/London", "Asia/Tokyo"), alarms.scheduledAlarms[0].triggerAtTime)
    TimeZone.setDefault(TimeZone.getTimeZone("Europe/London"))
    RearmReceiver().onReceive(context, Intent(Intent.ACTION_TIMEZONE_CHANGED))
    assertEquals(planned, alarms.scheduledAlarms[0].triggerAtTime)
  }

  @Test
  fun `a clock set by hand arms the stored reminders again at their wall-clock time`() {
    val planned = nineIn(TimeZone.getDefault().id)
    Reminders.replaceAll(context, listOf(Reminder("a", "Rent", "Due tomorrow", planned)))
    alarms.scheduledAlarms.toList().forEach { alarm -> alarm.operation?.let { app.getSystemService(AlarmManager::class.java).cancel(it) } }
    RearmReceiver().onReceive(context, Intent(Intent.ACTION_TIME_CHANGED))
    assertEquals(1, alarms.scheduledAlarms.size)
    assertEquals(planned, alarms.scheduledAlarms[0].triggerAtTime)
  }

  @Test
  fun `a reminder stored by a build that kept no wall-clock time keeps its instant`() {
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))
    val planned = nineIn("Asia/Kolkata")
    val prefs = context.getSharedPreferences("zero_reminders", Context.MODE_PRIVATE)
    prefs.edit().putString("pending", """[{"id":"old","title":"Rent","body":"Due today","fireAtMs":$planned}]""").apply()
    TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"))
    RearmReceiver().onReceive(context, Intent(Intent.ACTION_TIMEZONE_CHANGED))
    assertEquals(planned, alarms.scheduledAlarms[0].triggerAtTime)
  }

  @Test
  fun `the system tells the receiver about zone and clock changes, boot and updates`() {
    for (action in
        listOf(
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
        )) {
      val receivers = app.packageManager.queryBroadcastReceivers(Intent(action).setPackage(app.packageName), 0)
      assertTrue(action, receivers.any { it.activityInfo.name == RearmReceiver::class.java.name })
    }
  }
}
