import dayjs from 'dayjs';
import calendar from 'dayjs/plugin/calendar';
import advancedFormat from 'dayjs/plugin/advancedFormat';
import isSameOrAfter from 'dayjs/plugin/isSameOrAfter';
import isSameOrBefore from 'dayjs/plugin/isSameOrBefore';
import localeData from 'dayjs/plugin/localeData';
import {uses24HourClock} from 'react-native-localize';
import {getDeviceLocaleInfo, getFormatLocale} from './locale';
import {appendErrorLog} from './errorLog';
import {parseDate, type DateInput} from '../domain/dates';

dayjs.extend(calendar);
dayjs.extend(advancedFormat);
dayjs.extend(isSameOrAfter);
dayjs.extend(isSameOrBefore);
dayjs.extend(localeData);

const DAYJS_LOCALES: Record<string, () => void> = {
  ar: () => require('dayjs/locale/ar'),
  bg: () => require('dayjs/locale/bg'),
  bn: () => require('dayjs/locale/bn'),
  cs: () => require('dayjs/locale/cs'),
  da: () => require('dayjs/locale/da'),
  de: () => require('dayjs/locale/de'),
  el: () => require('dayjs/locale/el'),
  es: () => require('dayjs/locale/es'),
  fa: () => require('dayjs/locale/fa'),
  fi: () => require('dayjs/locale/fi'),
  fr: () => require('dayjs/locale/fr'),
  he: () => require('dayjs/locale/he'),
  hi: () => require('dayjs/locale/hi'),
  hr: () => require('dayjs/locale/hr'),
  hu: () => require('dayjs/locale/hu'),
  id: () => require('dayjs/locale/id'),
  it: () => require('dayjs/locale/it'),
  ja: () => require('dayjs/locale/ja'),
  ko: () => require('dayjs/locale/ko'),
  ms: () => require('dayjs/locale/ms'),
  nb: () => require('dayjs/locale/nb'),
  nl: () => require('dayjs/locale/nl'),
  pl: () => require('dayjs/locale/pl'),
  pt: () => require('dayjs/locale/pt'),
  ro: () => require('dayjs/locale/ro'),
  ru: () => require('dayjs/locale/ru'),
  sk: () => require('dayjs/locale/sk'),
  sv: () => require('dayjs/locale/sv'),
  th: () => require('dayjs/locale/th'),
  tr: () => require('dayjs/locale/tr'),
  uk: () => require('dayjs/locale/uk'),
  vi: () => require('dayjs/locale/vi'),
  zh: () => require('dayjs/locale/zh'),
};

// Cached locale data — recomputed by setDayjsLocale(), never per call.
let MONTHS = dayjs.months();
let WEEKDAYS = dayjs.weekdays();
let WEEKDAYS_SHORT = dayjs.weekdaysShort();

const refreshLocaleData = () => {
  MONTHS = dayjs.months();
  WEEKDAYS = dayjs.weekdays();
  WEEKDAYS_SHORT = dayjs.weekdaysShort();
};

/** The language dayjs was last switched to; null until the first switch. */
let appliedLanguage: string | null = null;

/**
 * Switches dayjs to `languageCode` and refreshes the cached month/weekday
 * arrays. Call this whenever the app language changes — dayjs.locale() alone
 * leaves the cached arrays (and therefore every calendar header) stale.
 * Switching to the language already applied does nothing: at start this
 * module sets the locale, then i18n's init announces the same language
 * (audit 2026-11-08 §8, "initialised twice at import").
 */
export const setDayjsLocale = (languageCode: string): void => {
  if (languageCode === appliedLanguage) {
    return;
  }
  try {
    const loader = DAYJS_LOCALES[languageCode];
    if (loader) {
      loader();
      dayjs.locale(languageCode);
    } else {
      dayjs.locale('en');
    }
    appliedLanguage = languageCode;
  } catch {
    // Stay on whatever locale is currently active; the next switch to this language tries again.
  }
  refreshLocaleData();
};

const initDayjsLocale = () => {
  try {
    // getFormatLocale() honours a user override; falling back to the device
    // locale only would revert the user's choice on every cold start.
    const languageCode = getFormatLocale().split('-')[0] ?? 'en';
    setDayjsLocale(languageCode);
  } catch {
    const {languageCode} = getDeviceLocaleInfo();
    setDayjsLocale(languageCode);
  }
};

initDayjsLocale();

/**
 * Display shapes (M32, v2.7.1). Intl orders them by the user's REGION, which
 * dayjs's per-language locales cannot: en-US "Oct 31, 2026", en-IN
 * "31 Oct 2026". Storage keys keep using formatDate with fixed patterns.
 */
const DISPLAY_DATE_OPTIONS = {
  dayMonth: {day: 'numeric', month: 'short'},
  /** A month's short name alone, "Nov" (a day tile's second line, CU7). */
  monthShort: {month: 'short'},
  /** A day header this year: "Sat, Oct 31" / "Sat 31 Oct" (H10). */
  weekdayDayMonth: {weekday: 'short', day: 'numeric', month: 'short'},
  monthYear: {month: 'short', year: 'numeric'},
  monthYearLong: {month: 'long', year: 'numeric'},
  date: {day: 'numeric', month: 'short', year: 'numeric'},
  dateLong: {day: 'numeric', month: 'long', year: 'numeric'},
  dateTime: {day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'},
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

type DisplayDateStyle = keyof typeof DISPLAY_DATE_OPTIONS;

// One formatter per locale + shape (+ clock): the day label runs once per list group.
const displayDateFormatters = new Map<string, Intl.DateTimeFormat>();

/**
 * Drops the cached display formatters. An Intl.DateTimeFormat fixes the time
 * zone when it is made, so one kept across a zone move shows every date in the
 * old zone: a 30 Nov row read "29 Nov" after a warm return (A-22, W8 Android).
 * The day clock (ui/hooks/useFreshWhileFocused) calls it on every return to the
 * foreground and at midnight; the next label makes them again, in the zone of now.
 */
export const forgetDisplayDateFormatters = (): void => {
  displayDateFormatters.clear();
};

/** The phone's 24-hour switch; a failed native read keeps the language's own clock. */
const phoneUses24HourClock = (): boolean | null => {
  try {
    return uses24HourClock();
  } catch (error) {
    appendErrorLog(error, false);
    return null;
  }
};

/**
 * The options for one shape. Every date is Gregorian, as months and their
 * names are (F40: an ar-SA phone defaults to the Umm al-Qura calendar, th-TH
 * to Buddhist years). A time follows the phone's 24-hour switch, not the
 * language's default clock (F19).
 */
const optionsFor = (style: DisplayDateStyle, clock24: boolean | null): Intl.DateTimeFormatOptions => {
  const base: Intl.DateTimeFormatOptions = {...DISPLAY_DATE_OPTIONS[style], calendar: 'gregory'};
  return style === 'dateTime' && clock24 !== null ? {...base, hourCycle: clock24 ? 'h23' : 'h12'} : base;
};

/**
 * `locale` with the Gregorian calendar in its Unicode extension
 * (`ar-SA` → `ar-SA-u-ca-gregory`), replacing any calendar it named; its
 * other keywords and a private use part are kept (E-08). The `calendar`
 * option alone is not enough on iOS: Hermes passes "gregory" to
 * `[NSCalendar initWithCalendarIdentifier:]`, which knows it as "gregorian",
 * gets nil, and NSDateFormatter keeps the locale's own calendar (Umm al-Qura
 * for ar-SA, Persian for fa-IR, Buddhist for th-TH). NSLocale does read the
 * tag's extension.
 * @internal Exported for its tests; formatDisplayDate is the way in.
 */
export const withGregorianCalendar = (locale: string): string => {
  const subtags = locale.split('-');
  const isSingleton = (subtag: string): boolean => subtag.length === 1;
  const u = subtags.findIndex(subtag => subtag.toLowerCase() === 'u');
  if (u === -1) {
    // Singletons stand in letter order; the private use part ('x') is always last.
    const after = subtags.findIndex((subtag, at) => at > 0 && isSingleton(subtag) && subtag.toLowerCase() > 'u');
    const at = after === -1 ? subtags.length : after;
    return [...subtags.slice(0, at), 'u', 'ca', 'gregory', ...subtags.slice(at)].join('-');
  }
  const end = subtags.findIndex((subtag, at) => at > u && isSingleton(subtag));
  const stop = end === -1 ? subtags.length : end;
  const extension = subtags.slice(u + 1, stop);
  // Attributes (3 to 8 characters) come before the first two-character key; a key owns the longer subtags after it.
  const firstKey = extension.findIndex(subtag => subtag.length === 2);
  const attributes = firstKey === -1 ? extension : extension.slice(0, firstKey);
  const keywords: string[][] = [];
  for (const subtag of firstKey === -1 ? [] : extension.slice(firstKey)) {
    const last = keywords[keywords.length - 1];
    if (subtag.length === 2 || last === undefined) {
      keywords.push([subtag]);
    } else {
      last.push(subtag);
    }
  }
  const kept = keywords.filter(([key]) => key?.toLowerCase() !== 'ca');
  return [...subtags.slice(0, u + 1), ...attributes, 'ca', 'gregory', ...kept.flat(), ...subtags.slice(stop)].join('-');
};

/**
 * A tag this engine's Intl rejects (a stale override, say), or an option it
 * does not know (calendar, hourCycle), must not take every list down. The
 * fallbacks drop those options: first in the user's locale (still Gregorian by
 * its tag), then in en-US. Logged once: the caller caches the result under its key.
 */
const makeFormatter = (locale: string, style: DisplayDateStyle, clock24: boolean | null): Intl.DateTimeFormat => {
  const gregorian = withGregorianCalendar(locale);
  try {
    return new Intl.DateTimeFormat(gregorian, optionsFor(style, clock24));
  } catch (error) {
    appendErrorLog(error, false);
  }
  try {
    return new Intl.DateTimeFormat(gregorian, DISPLAY_DATE_OPTIONS[style]);
  } catch {
    // Not every engine takes every extension: the plain tag next.
  }
  try {
    return new Intl.DateTimeFormat(locale, DISPLAY_DATE_OPTIONS[style]);
  } catch {
    // The locale itself is rejected (already logged above).
    return new Intl.DateTimeFormat('en-US', DISPLAY_DATE_OPTIONS[style]);
  }
};

export const formatDisplayDate = (
  date: DateInput,
  style: DisplayDateStyle,
  locale: string = getFormatLocale(),
): string => {
  // A missing date is blank: parseDate would read it as now and show today.
  if (date === null || date === undefined || date === '') {
    return '';
  }
  // The switch is read per call: it can change while the app is in the background.
  const clock24 = style === 'dateTime' ? phoneUses24HourClock() : null;
  const key = `${locale}|${style}|${String(clock24)}`;
  let formatter = displayDateFormatters.get(key);
  if (!formatter) {
    formatter = makeFormatter(locale, style, clock24);
    displayDateFormatters.set(key, formatter);
  }
  // Through dayjs so a 'YYYY-MM-DD' key is that LOCAL day, not UTC midnight.
  const parsed = parseDate(date);
  // Intl throws on an invalid Date; one garbage row from an old import must
  // not take the list down, so it reads "Invalid Date" as its day key does.
  return parsed.isValid() ? formatter.format(parsed.toDate()) : parsed.format();
};

/**
 * A month as the user sees it (3.0, plan P11): the month's name and year
 * ("November 2026") when months start on the 1st; otherwise its first and
 * last day ("7 Nov – 6 Dec"), with the year when it is not `thisYear`
 * ("7 Dec 2025 – 6 Jan 2026" names both when they differ).
 */
export const formatMonthLabel = (
  period: {start: string; next: string},
  style: 'monthYear' | 'monthYearLong' = 'monthYearLong',
  thisYear: number = new Date().getFullYear(),
  locale: string = getFormatLocale(),
): string => {
  // A month from the 1st is named; any other start day is shown by its days.
  if (Number(period.start.slice(8, 10)) === 1) {
    return formatDisplayDate(period.start, style, locale);
  }
  const last = parseDate(period.next).subtract(1, 'day').format('YYYY-MM-DD');
  const startYear = Number(period.start.slice(0, 4));
  const lastYear = Number(last.slice(0, 4));
  const from = formatDisplayDate(period.start, startYear === lastYear ? 'dayMonth' : 'date', locale);
  const to = formatDisplayDate(last, lastYear === thisYear && startYear === lastYear ? 'dayMonth' : 'date', locale);
  return `${from} – ${to}`;
};

// Use cached locale data - no array recreation on each call
export const getMonthNames = (): string[] => MONTHS;

/**
 * The twelve short month names as the region writes them (C16: en-IN "Sept"),
 * the same names the rows and the Date field use, so a month is never "Sep"
 * on one screen and "Sept" on the next (F55). Formatters are cached per locale.
 */
const MONTH_INDEXES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
export const getMonthNamesShort = (locale: string = getFormatLocale()): string[] =>
  MONTH_INDEXES.map(index => formatDisplayDate(new Date(2000, index, 1), 'monthShort', locale));
export const getWeekdayNames = (): string[] => WEEKDAYS;
export const getWeekdayShortNames = (): string[] => WEEKDAYS_SHORT;

/** Translated by src/i18n on every language change; utils stay free of i18next. */
interface CalendarLabels {
  today: string;
  tomorrow: string;
  yesterday: string;
}

let calendarLabels: CalendarLabels = {today: '', tomorrow: '', yesterday: ''};

export const setCalendarLabels = (labels: CalendarLabels): void => {
  calendarLabels = labels;
};

/**
 * A day's label: Today, Tomorrow, Yesterday, a weekday for the week ahead, and
 * otherwise the weekday, day and month in the locale's order, with the year
 * only for another year (H10: no "Last Tuesday", no year inside the month).
 */
export const formatCalendar = (date: DateInput): string => {
  const parsed = parseDate(date);
  // Bracketed: a literal for dayjs. The locale's own date (M32), not 'Do MMM YYYY'.
  const dated = '[' + formatDisplayDate(parsed, parsed.year() === dayjs().year() ? 'weekdayDayMonth' : 'date') + ']';
  return parsed.calendar(null, {
    sameDay: '[' + calendarLabels.today + ']',
    nextDay: '[' + calendarLabels.tomorrow + ']',
    nextWeek: 'dddd',
    lastDay: '[' + calendarLabels.yesterday + ']',
    lastWeek: dated,
    sameElse: dated,
  });
};
