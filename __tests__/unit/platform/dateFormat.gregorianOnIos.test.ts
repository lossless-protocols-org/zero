/**
 * E-08 (device pass 2026-12-13, iPhone, region Saudi Arabia): day headers, the
 * Add form's date and the month chip's spoken label came out in the Hijri
 * calendar ("٤ رجب، ١٤٤٨ هـ") beside Gregorian months, budgets and reports.
 *
 * Why: Hermes on iOS (lib/Platform/Intl/PlatformIntlApple.mm) hands the
 * `calendar` option to `[NSCalendar initWithCalendarIdentifier:]` as it is.
 * "gregory" is the BCP 47 name; Apple's is "gregorian", so the calendar is nil
 * and NSDateFormatter keeps the locale's own: islamic-umalqura for ar-SA,
 * persian for fa-IR, buddhist for th-TH. The locale's `-u-ca-gregory`
 * extension does reach NSLocale, which reads it (checked with Foundation on
 * macOS, 2026-12-13). So the tag carries the calendar, and the option stays
 * for every engine that reads it.
 *
 * The engine is modelled here: Node reads the option, so it is dropped before
 * Node's Intl sees it, as Hermes on iOS in effect does.
 */
import {formatDisplayDate, formatMonthLabel, withGregorianCalendar} from '../../../src/platform/dateFormat';

const RealDateTimeFormat = Intl.DateTimeFormat;
const tagsAsked: string[] = [];

beforeAll(() => {
  jest.spyOn(Intl, 'DateTimeFormat').mockImplementation((locales, options) => {
    tagsAsked.push(String(locales));
    const rest: Intl.DateTimeFormatOptions = {...options};
    delete rest.calendar;
    return new RealDateTimeFormat(locales, rest);
  });
});
afterAll(() => jest.restoreAllMocks());

const DAY = '2026-12-13';

describe('every date is Gregorian, even where the engine ignores the calendar option', () => {
  it.each([
    ['ar-SA', /ديسمبر/, /[٢2][٠0][٢2][٦6]/],
    ['fa-IR', /دسامبر/, /[۲2][۰0][۲2][۶6]/],
    ['th-TH', /ธ\.ค\./, /2026/],
  ])('%s: a date names December 2026', (locale, month, year) => {
    const shown = formatDisplayDate(DAY, 'date', locale);
    expect(shown).toMatch(month);
    expect(shown).toMatch(year);
  });

  it('the month label (the month chip says it) is Gregorian too', () => {
    expect(formatMonthLabel({start: '2026-12-01', next: '2027-01-01'}, 'monthYearLong', 2026, 'fa-IR')).toMatch(
      /دسامبر/,
    );
  });

  it('asks Intl for the Gregorian calendar in the locale tag itself', () => {
    formatDisplayDate(DAY, 'dayMonth', 'ar-SA');
    expect(tagsAsked).toContain('ar-SA-u-ca-gregory');
  });
});

describe('withGregorianCalendar', () => {
  it.each([
    ['ar-SA', 'ar-SA-u-ca-gregory'],
    ['en', 'en-u-ca-gregory'],
    // A tag with its own Unicode extension keeps it; a calendar already there is replaced.
    ['ar-SA-u-nu-latn', 'ar-SA-u-ca-gregory-nu-latn'],
    ['th-TH-u-ca-buddhist', 'th-TH-u-ca-gregory'],
    ['fa-IR-u-ca-persian-nu-latn', 'fa-IR-u-ca-gregory-nu-latn'],
    // A private use part stays last.
    ['en-US-x-test', 'en-US-u-ca-gregory-x-test'],
  ])('%s becomes %s', (tag, wanted) => {
    expect(withGregorianCalendar(tag)).toBe(wanted);
  });
});
