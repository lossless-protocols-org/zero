package com.anotherwhy.zero.reminders

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.anotherwhy.zero.R
import java.util.Calendar
import java.util.GregorianCalendar
import java.util.Locale
import java.util.TimeZone
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * One reminder, as JS plans it (src/pro/reminders.ts). `wallClock` is added here when it is
 * stored: the day and time `fireAtMs` read on the phone when it was planned ("2027-03-05T09:00:00.000").
 * The alarm is armed from it, so a reminder fires at the same local time after the phone changes
 * time zone, as the iOS calendar trigger does (launch item E-06). Null for a reminder stored by a
 * build before this: it keeps its instant.
 */
data class Reminder(
    val id: String,
    val title: String,
    val body: String,
    val fireAtMs: Long,
    val wallClock: String? = null,
) {
  fun toJson(): JSONObject =
      JSONObject().put("id", id).put("title", title).put("body", body).put("fireAtMs", fireAtMs).apply {
        if (wallClock != null) put("wallClock", wallClock)
      }

  /** With the wall-clock time `fireAtMs` reads in the phone's zone now, unless it already has one. */
  fun stamped(): Reminder = if (wallClock != null) this else copy(wallClock = WallClock.of(fireAtMs))

  /** At its wall-clock time in `zone` (the phone's zone as it is now); unchanged without one, or if it cannot be read. */
  fun inZoneNow(zone: TimeZone = TimeZone.getDefault()): Reminder =
      wallClock?.let { WallClock.instant(it, zone) }?.let { copy(fireAtMs = it) } ?: this

  companion object {
    fun fromJson(json: JSONObject): Reminder? =
        try {
          Reminder(
              json.getString("id"),
              json.getString("title"),
              json.getString("body"),
              json.getLong("fireAtMs"),
              if (json.has("wallClock")) json.getString("wallClock") else null,
          )
        } catch (e: JSONException) {
          null
        }

    /** A JSON array as JS sends it; entries that are not reminders are left out. */
    fun listFrom(json: String): List<Reminder> {
      val array = JSONArray(json)
      return (0 until array.length()).mapNotNull { i -> array.optJSONObject(i)?.let(::fromJson) }
    }
  }
}

/** A day and time with no zone, "yyyy-MM-ddTHH:mm:ss.SSS" (whole, so an unchanged zone gives the same instant back), read and written in the phone's zone at the time of the call. */
internal object WallClock {
  private val SHAPE = Regex("""(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{3})""")

  fun of(instantMs: Long): String =
      Calendar.getInstance().run {
        timeInMillis = instantMs
        String.format(
            Locale.ROOT,
            "%04d-%02d-%02dT%02d:%02d:%02d.%03d",
            get(Calendar.YEAR),
            get(Calendar.MONTH) + 1,
            get(Calendar.DAY_OF_MONTH),
            get(Calendar.HOUR_OF_DAY),
            get(Calendar.MINUTE),
            get(Calendar.SECOND),
            get(Calendar.MILLISECOND),
        )
      }

  /** The instant of `wallClock` in the phone's zone now (a clock change is the calendar's to handle); null if it is not one. */
  fun instant(wallClock: String, zone: TimeZone = TimeZone.getDefault()): Long? {
    val (year, month, day, hour, minute, second, millis) = SHAPE.matchEntire(wallClock)?.destructured ?: return null
    return GregorianCalendar(zone).run {
      clear()
      set(year.toInt(), month.toInt() - 1, day.toInt(), hour.toInt(), minute.toInt(), second.toInt())
      set(Calendar.MILLISECOND, millis.toInt())
      timeInMillis
    }
  }
}

/**
 * Reminders for recurring rules (3.0, plan P9), Android side. Local only: an
 * inexact alarm per reminder (no exact-alarm permission, allowed while the
 * phone dozes), and a receiver that posts the notification. The list is kept
 * in the app's own preferences, so the receiver can arm it again after a
 * restart, an update, or a change of time zone or clock, without JS. Nothing
 * is sent anywhere.
 *
 * The rule (launch item E-06, the same on iOS): a reminder fires at its local
 * wall-clock time, 09:00 on its day where the phone then is. An alarm is an
 * instant, so each reminder keeps its wall-clock time and the alarm is worked
 * out from it again whenever the zone or the clock changes. Inexact: the
 * system may deliver it up to an hour after, later while dozing.
 */
object Reminders {
  private const val PREFS = "zero_reminders"
  private const val KEY = "pending"
  private const val CHANNEL = "reminders"
  const val EXTRA_ID = "id"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun stored(context: Context): List<Reminder> =
      try {
        Reminder.listFrom(prefs(context).getString(KEY, "[]") ?: "[]")
      } catch (e: JSONException) {
        emptyList()
      }

  private fun store(context: Context, reminders: List<Reminder>) {
    val array = JSONArray()
    reminders.forEach { array.put(it.toJson()) }
    prefs(context).edit().putString(KEY, array.toString()).apply()
  }

  /** One alarm per reminder: its own data URI keeps the PendingIntents apart. */
  private fun alarmIntent(context: Context, id: String, flags: Int): PendingIntent? =
      PendingIntent.getBroadcast(
          context,
          0,
          Intent(context, ReminderReceiver::class.java)
              .setAction("${context.packageName}.REMIND")
              .setData(Uri.parse("zero-reminder:$id"))
              .putExtra(EXTRA_ID, id),
          flags or PendingIntent.FLAG_IMMUTABLE,
      )

  /** Replaces every pending reminder with `reminders`: the old alarms cancelled, the new ones armed and stored. */
  fun replaceAll(context: Context, reminders: List<Reminder>) {
    val alarms = context.getSystemService(AlarmManager::class.java) ?: return
    for (old in stored(context)) {
      alarmIntent(context, old.id, PendingIntent.FLAG_NO_CREATE)?.let { alarms.cancel(it) }
    }
    val now = System.currentTimeMillis()
    val ahead = reminders.filter { it.fireAtMs > now }.map { it.stamped() }
    store(context, ahead)
    arm(context, ahead)
  }

  /** How late a reminder may still be shown: one due while the phone was off comes at boot, not a day later. */
  private const val LATE_MS = 24 * 60 * 60 * 1000L

  /**
   * Arms the stored reminders again (after a restart, an update of the app, or a change of time
   * zone or clock), each at its wall-clock time in the zone the phone is in now.
   * One whose time passed while the phone was off, within the last day, fires
   * at once (an alarm set in the past goes off immediately); older ones are dropped.
   */
  fun rearm(context: Context, zoneId: String? = null) {
    val now = System.currentTimeMillis()
    val zone = zoneNamed(zoneId) ?: TimeZone.getDefault()
    val kept = stored(context).map { it.inZoneNow(zone) }.filter { it.fireAtMs > now - LATE_MS }
    store(context, kept)
    arm(context, kept)
  }

  /**
   * The zone a TIMEZONE_CHANGED broadcast names, so the re-arm does not wait for this process's
   * default zone to be updated. Null for no name or one that is not a zone (`getTimeZone` answers
   * GMT for those, which would move every reminder).
   */
  private fun zoneNamed(id: String?): TimeZone? =
      id?.takeIf { it in TimeZone.getAvailableIDs() }?.let(TimeZone::getTimeZone)

  private fun arm(context: Context, reminders: List<Reminder>) {
    val alarms = context.getSystemService(AlarmManager::class.java) ?: return
    for (reminder in reminders) {
      val intent = alarmIntent(context, reminder.id, PendingIntent.FLAG_UPDATE_CURRENT) ?: continue
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, reminder.fireAtMs, intent)
    }
  }

  /** Posts a stored reminder's notification and forgets it. One that is no longer stored was replaced: nothing. */
  fun post(context: Context, id: String) {
    val all = stored(context)
    val reminder = all.firstOrNull { it.id == id } ?: return
    store(context, all.filter { it.id != id })
    val manager = NotificationManagerCompat.from(context)
    if (!manager.areNotificationsEnabled()) {
      return
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(
          NotificationChannel(CHANNEL, context.getString(R.string.reminders_channel), NotificationManager.IMPORTANCE_DEFAULT),
      )
    }
    val open =
        context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
          PendingIntent.getActivity(
              context,
              0,
              it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
              PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
          )
        }
    val notification =
        NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_widget_logo)
            .setContentTitle(reminder.title)
            .setContentText(reminder.body)
            .setContentIntent(open)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .build()
    try {
      manager.notify(reminder.id.hashCode(), notification)
    } catch (e: SecurityException) {
      // Notifications were switched off between the check and here: nothing to show.
    }
  }
}
