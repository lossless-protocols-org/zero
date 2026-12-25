import UserNotifications
import XCTest

@testable import ZeroShared

/// Launch item E-06: a reminder fires at the same local wall-clock time after the phone changes
/// time zone. On iOS that rests on what is handed to the calendar trigger: the day and time to
/// the minute as the phone reads them when it is planned, with no time zone attached.
final class ReminderTriggerTests: XCTestCase {
  private func calendar(_ zone: String) throws -> Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = try XCTUnwrap(TimeZone(identifier: zone))
    return calendar
  }

  /// 09:00 on 5 March 2027 on the wall clock of `zone`, as JS plans it (milliseconds).
  private func nineOnTheFifth(_ zone: String) throws -> Double {
    let date = try XCTUnwrap(
      try calendar(zone).date(from: DateComponents(year: 2027, month: 3, day: 5, hour: 9, minute: 0)))
    return date.timeIntervalSince1970 * 1000
  }

  func testTheComponentsAreTheDayAndTimeToTheMinuteAsThePhoneReadsThem() throws {
    let kolkata = try calendar("Asia/Kolkata")
    let components = ZeroReminderTrigger.components(fireAtMs: try nineOnTheFifth("Asia/Kolkata"), calendar: kolkata)
    XCTAssertEqual(components.year, 2027)
    XCTAssertEqual(components.month, 3)
    XCTAssertEqual(components.day, 5)
    XCTAssertEqual(components.hour, 9)
    XCTAssertEqual(components.minute, 0)
    // Nothing finer or coarser: a second would be matched too, a weekday could contradict the day.
    XCTAssertNil(components.second)
    XCTAssertNil(components.nanosecond)
    XCTAssertNil(components.weekday)
    XCTAssertNil(components.era)
  }

  func testTheComponentsCarryNoTimeZoneAndNoCalendar() throws {
    let components = ZeroReminderTrigger.components(
      fireAtMs: try nineOnTheFifth("Asia/Kolkata"), calendar: try calendar("Asia/Kolkata"))
    XCTAssertNil(components.timeZone, "a zone would pin the reminder to the instant, not the wall clock")
    XCTAssertNil(components.calendar)
  }

  func testTheSameComponentsAreNineOnTheSameDayInWhateverZoneThePhoneIsIn() throws {
    let planned = try nineOnTheFifth("Asia/Kolkata")
    let components = ZeroReminderTrigger.components(fireAtMs: planned, calendar: try calendar("Asia/Kolkata"))
    for zone in ["America/New_York", "Asia/Tokyo", "Europe/London", "Pacific/Kiritimati"] {
      let there = try XCTUnwrap(try calendar(zone).date(from: components))
      XCTAssertEqual(there.timeIntervalSince1970 * 1000, try nineOnTheFifth(zone), zone)
    }
    // And it is a different instant: New York's 09:00 is ten and a half hours after Kolkata's.
    XCTAssertEqual(try nineOnTheFifth("America/New_York") - planned, 10.5 * 3_600_000)
  }

  func testAnInstantLateInTheDayKeepsItsOwnLocalDay() throws {
    // 23:30 on the 5th in Tokyo is still the 5th there, though it is the 5th 14:30 in UTC and the 5th 09:30 in New York.
    let tokyo = try calendar("Asia/Tokyo")
    let late = try XCTUnwrap(tokyo.date(from: DateComponents(year: 2027, month: 3, day: 5, hour: 23, minute: 30)))
    let components = ZeroReminderTrigger.components(fireAtMs: late.timeIntervalSince1970 * 1000, calendar: tokyo)
    XCTAssertEqual([components.day, components.hour, components.minute], [5, 23, 30])
  }

  func testTheTriggerBuiltFromThemFiresOnceAndMatchesTheSameComponents() throws {
    let components = ZeroReminderTrigger.components(
      fireAtMs: try nineOnTheFifth("Asia/Kolkata"), calendar: try calendar("Asia/Kolkata"))
    // As ZeroReminders.mm builds it.
    let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
    XCTAssertFalse(trigger.repeats)
    XCTAssertEqual(trigger.dateComponents.hour, 9)
    XCTAssertEqual(trigger.dateComponents.day, 5)
    XCTAssertNil(trigger.dateComponents.timeZone)
  }

  func testTheObjectiveCEntryUsesThePhonesOwnCalendar() {
    let now = Date().timeIntervalSince1970 * 1000 + 86_400_000
    XCTAssertEqual(
      ZeroReminderTrigger.components(fireAtMs: now),
      ZeroReminderTrigger.components(fireAtMs: now, calendar: .current))
  }
}
