import Foundation

/// When a reminder for a recurring entry fires (3.0, plan P9; launch item E-06).
///
/// The rule, the same on both platforms: a reminder is planned for 09:00 on its day on the
/// phone's wall clock, and it fires at 09:00 on that day on the wall clock of wherever the
/// phone then is. JS plans an instant (`fireAtMs`, src/pro/reminders.ts); this turns it into
/// the calendar day and time it reads on the phone now, with no time zone attached, so the
/// system's calendar trigger matches that day and time in whatever zone the phone is in when
/// it comes. Android does the same by hand (Reminders.kt: the wall-clock time is stored and
/// the alarm is armed again when the zone or the clock changes).
///
/// Here, not in ZeroReminders.mm, so that it has a test (ReminderTriggerTests): a late or
/// missing reminder is silent by nature.
@objc(ZeroReminderTrigger)
public final class ZeroReminderTrigger: NSObject {
  /// The fields a trigger matches: a full day and time to the minute, so it can match once only.
  static let fields: Set<Calendar.Component> = [.year, .month, .day, .hour, .minute]

  /// What ZeroReminders.mm hands to `UNCalendarNotificationTrigger`, never repeating.
  @objc(componentsForFireAtMs:)
  public static func components(fireAtMs: Double) -> DateComponents {
    components(fireAtMs: fireAtMs, calendar: .current)
  }

  /// The day and time `fireAtMs` reads in `calendar`'s zone, carrying no zone and no calendar of its own.
  static func components(fireAtMs: Double, calendar: Calendar) -> DateComponents {
    var components = calendar.dateComponents(fields, from: Date(timeIntervalSince1970: fireAtMs / 1000))
    // A zone here would pin the trigger to the instant: 09:00 where it was planned, not where the phone is.
    components.timeZone = nil
    components.calendar = nil
    return components
  }
}
