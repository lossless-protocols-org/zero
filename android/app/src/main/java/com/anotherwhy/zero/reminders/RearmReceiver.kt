package com.anotherwhy.zero.reminders

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Alarms do not survive a restart (or an update of the app), and an alarm is an
 * instant, so it does not follow the phone to a new time zone or a clock set by
 * hand: arms the stored reminders again at their wall-clock time, without
 * starting JS (launch item E-06). Listens for the system's own broadcasts only
 * (BOOT_COMPLETED, MY_PACKAGE_REPLACED, TIMEZONE_CHANGED, TIME_SET; the last
 * two are among the few a manifest receiver may still be sent).
 */
class RearmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      // The broadcast names the new zone ("time-zone", Intent.EXTRA_TIMEZONE from API 30): used
      // as given, so a process whose default zone is not updated yet still arms the right instant.
      Intent.ACTION_TIMEZONE_CHANGED -> Reminders.rearm(context, intent.getStringExtra("time-zone"))
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED -> Reminders.rearm(context)
    }
  }
}
