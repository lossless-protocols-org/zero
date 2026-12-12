/**
 * M32 (v2.7.1): display dates follow the user's locale — the order of day and
 * month by region — instead of an English literal ('Do MMM YYYY').
 * Fix run F1: F19 (A-310, the phone's 24-hour switch), F40 (I-110, Gregorian
 * dates on an ar-SA phone), F55 (A-014, one short name per month, C16).
 */
import dayjs from 'dayjs';
import {formatCalendar, formatDisplayDate, getMonthNamesShort} from '../../../src/platform/dateFormat';
import {clearErrorLog, getErrorLog} from '../../../src/platform/errorLog';
import {setMockUses24HourClock} from '../../harness/mocks/localize';

afterEach(() => setMockUses24HourClock(false));

describe('formatDisplayDate', () => {
  it('orders day and month by region, not by language', () => {
    expect(formatDisplayDate('2026-10-31', 'dayMonth', 'en-US')).toBe('Oct 31');
    expect(formatDisplayDate('2026-10-31', 'dayMonth', 'en-GB')).toBe('31 Oct');
  });

  it('shortens a month for the compact month pill', () => {
    expect(formatDisplayDate('2026-10-01', 'monthYear', 'en-US')).toBe('Oct 2026');
    expect(formatDisplayDate('2026-10-01', 'monthYear', 'tr-TR')).toBe('Eki 2026');
  });

  it('adds the year for a full date', () => {
    expect(formatDisplayDate('2026-10-31', 'date', 'en-US')).toBe('Oct 31, 2026');
    expect(formatDisplayDate('2026-10-31', 'date', 'en-IN')).toBe('31 Oct 2026');
  });

  it('adds the time in the phone clock', () => {
    setMockUses24HourClock(true);
    const text = formatDisplayDate('2026-10-31T14:05:00', 'dateTime', 'en-GB');
    expect(text).toContain('31 Oct 2026');
    expect(text).toContain('14:05');
  });

  it('shows times on a 24-hour clock when the phone uses one, whatever the language', () => {
    setMockUses24HourClock(true);
    expect(formatDisplayDate('2026-10-31T14:05:00', 'dateTime', 'en-US')).toContain('14:05');
    setMockUses24HourClock(false);
    const twelve = formatDisplayDate('2026-10-31T14:05:00', 'dateTime', 'en-GB');
    expect(twelve).not.toContain('14:05');
    expect(twelve).toContain('2:05');
  });

  it('formats dates in the Gregorian calendar the months are counted in', () => {
    // An ar-SA iPhone defaults to the Umm al-Qura calendar; a th-TH phone counts Buddhist years.
    const arabic = formatDisplayDate('2026-12-06', 'date', 'ar-SA-u-ca-islamic-umalqura');
    expect(arabic).toContain('ديسمبر');
    expect(arabic).toContain('٢٠٢٦');
    expect(formatDisplayDate('2026-12-06', 'date', 'th-TH')).toContain('2026');
    expect(formatDisplayDate('2026-12-06', 'monthYear', 'th-TH')).not.toContain('2569');
  });

  it('writes September with the same short name in rows and in month lists for en-IN', () => {
    const inRow = formatDisplayDate('2026-09-14', 'dayMonth', 'en-IN');
    const shortName = getMonthNamesShort('en-IN')[8] ?? '';
    expect(shortName).toBe('Sept');
    expect(inRow).toContain(shortName);
    expect(getMonthNamesShort('en-US')[8]).toBe('Sep');
  });

  it('reads a date-only key as that local day', () => {
    // dayjs parses 'YYYY-MM-DD' as local midnight; new Date() would read UTC.
    expect(formatDisplayDate('2026-01-01', 'date', 'en-US')).toBe('Jan 1, 2026');
  });

  it('shows an unparseable date as text instead of throwing', () => {
    expect(formatDisplayDate('garbage', 'dayMonth', 'en-US')).toBe('Invalid Date');
  });

  it('shows a missing date as blank, not as today', () => {
    expect(formatDisplayDate('', 'date', 'en-US')).toBe('');
    expect(formatDisplayDate(null, 'date', 'en-US')).toBe('');
    expect(formatDisplayDate(undefined, 'date', 'en-US')).toBe('');
  });

  it('falls back to en-US for a locale Intl rejects, logging it once', () => {
    clearErrorLog();
    expect(formatDisplayDate('2026-10-31', 'date', 'bad_TAG!')).toBe('Oct 31, 2026');
    expect(formatDisplayDate('2026-10-30', 'date', 'bad_TAG!')).toBe('Oct 30, 2026');
    expect(getErrorLog()).toHaveLength(1);
  });

  // Review fix P4-17 (M1): an engine whose Intl rejects the calendar or hourCycle option (not yet
  // checked on Hermes on a device) must still show dates: the fallback drops those options, keeping
  // the user's locale when it can, rather than throwing on them a second time.
  describe('on an Intl that rejects the calendar and hourCycle options', () => {
    const RealDateTimeFormat = Intl.DateTimeFormat;
    beforeEach(() => {
      jest
        .spyOn(Intl, 'DateTimeFormat')
        .mockImplementation((locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) => {
          if (options?.calendar !== undefined || options?.hourCycle !== undefined) {
            throw new RangeError('Invalid option : calendar');
          }
          return new RealDateTimeFormat(locales, options);
        });
    });
    afterEach(() => jest.restoreAllMocks());

    it('keeps the locale and drops the options, logging it once', () => {
      clearErrorLog();
      const plain = new RealDateTimeFormat('en-AU', {day: 'numeric', month: 'short', year: 'numeric'});
      expect(formatDisplayDate('2026-10-31', 'date', 'en-AU')).toBe(plain.format(new Date(2026, 9, 31)));
      expect(formatDisplayDate('2026-10-30', 'date', 'en-AU')).toBe(plain.format(new Date(2026, 9, 30)));
      expect(getErrorLog()).toHaveLength(1);
    });

    it('falls back to en-US without the options for a locale it rejects too', () => {
      expect(formatDisplayDate('2026-10-31', 'date', 'worse_TAG!')).toBe('Oct 31, 2026');
    });
  });

  it('translates month names', () => {
    expect(formatDisplayDate('2026-10-31', 'date', 'tr-TR')).toContain('Eki');
  });
});

/**
 * H10 (design audit 2026-12): a day header older than a week read "27 Nov
 * 2026" (the year inside the shown month), and the week before read "Last
 * Tuesday". Both are the weekday, day and month in the locale's own order;
 * the year shows only for another year. Today and Yesterday stay words.
 */
describe('H10: the weekday-day-month preset and the day headers', () => {
  it('keeps the locale order', () => {
    expect(formatDisplayDate('2026-10-31', 'weekdayDayMonth', 'en-US')).toBe('Sat, Oct 31');
    expect(formatDisplayDate('2026-10-31', 'weekdayDayMonth', 'en-GB')).toBe('Sat 31 Oct');
  });

  it('labels a day of this year with no year, and the week before with no "Last"', () => {
    const daysAgo = (n: number) => dayjs().subtract(n, 'day').format('YYYY-MM-DD');
    for (const day of [daysAgo(3), daysAgo(10)]) {
      const thisYear = day.startsWith(String(dayjs().year()));
      expect(formatCalendar(day)).toBe(formatDisplayDate(day, thisYear ? 'weekdayDayMonth' : 'date'));
    }
    expect(formatCalendar('2020-03-01')).toBe(formatDisplayDate('2020-03-01', 'date'));
  });
});
