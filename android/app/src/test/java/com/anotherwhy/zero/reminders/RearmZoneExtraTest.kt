package com.anotherwhy.zero.reminders

import android.app.AlarmManager
import android.app.Application
import android.content.Context
import android.content.Intent
import java.util.Calendar
import java.util.TimeZone
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * Review of Wave 2, finding 2 (E-06): the re-arm after a time zone change uses the zone the
 * broadcast names ("time-zone"), so it does not depend on this process's default zone having
 * been updated before the receiver runs.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class RearmZoneExtraTest {
  private val app: Application = RuntimeEnvironment.getApplication()
  private val context: Context = app
  private val alarms = shadowOf(app.getSystemService(AlarmManager::class.java))
  private val startZone: TimeZone = TimeZone.getDefault()

  @After
  fun restoreZone() {
    TimeZone.setDefault(startZone)
  }

  private fun nineIn(zone: String, like: Long? = null): Long {
    val day = Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata")).apply {
      if (like != null) timeInMillis = like else add(Calendar.DAY_OF_MONTH, 3)
    }
    return Calendar.getInstance(TimeZone.getTimeZone(zone)).run {
      clear()
      set(day.get(Calendar.YEAR), day.get(Calendar.MONTH), day.get(Calendar.DAY_OF_MONTH), 9, 0, 0)
      timeInMillis
    }
  }

  @Test
  fun `the zone the broadcast names is used while the process default is still the old one`() {
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))
    val planned = nineIn("Asia/Kolkata")
    Reminders.replaceAll(context, listOf(Reminder("a", "Rent", "Due tomorrow", planned)))

    // The process default is NOT updated: only the broadcast says where the phone now is.
    val changed = Intent(Intent.ACTION_TIMEZONE_CHANGED).putExtra("time-zone", "America/New_York")
    RearmReceiver().onReceive(context, changed)

    val expected = nineIn("America/New_York", like = planned)
    assertEquals(1, alarms.scheduledAlarms.size)
    assertEquals(expected, alarms.scheduledAlarms[0].triggerAtTime)
    assertEquals(listOf(expected), Reminders.stored(context).map { it.fireAtMs })
  }

  @Test
  fun `a zone name that is not one falls back to the phone's own zone`() {
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))
    val planned = nineIn("Asia/Kolkata")
    Reminders.replaceAll(context, listOf(Reminder("a", "Rent", "Due tomorrow", planned)))

    RearmReceiver().onReceive(context, Intent(Intent.ACTION_TIMEZONE_CHANGED).putExtra("time-zone", "Not/AZone"))

    assertEquals(planned, alarms.scheduledAlarms[0].triggerAtTime)
  }
}
