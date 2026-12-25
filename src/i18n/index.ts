import i18n, {type FormatterModule} from 'i18next';
import {initReactI18next} from 'react-i18next';
import {getFormatLocale, setLocaleOverride} from '../platform/locale';
import {setCalendarLabels, setDayjsLocale} from '../platform/dateFormat';
import {formatNumber} from '../platform/numberFormat';
import en from './locales/en.json';

const resources = {
  en: {translation: en},
} as const;

// Dates follow the language: dayjs's month/weekday names and the
// Today/Yesterday labels move with every change, including the first one.
i18n.on('languageChanged', language => {
  setDayjsLocale(language);
  setCalendarLabels({
    today: i18n.t('calendar.today'),
    tomorrow: i18n.t('calendar.tomorrow'),
    yesterday: i18n.t('calendar.yesterday'),
  });
});

/**
 * N-77: every `{{count}}` is a number of things, printed with the app's number
 * formatter (the format locale, so "12,000 entries" or "12.000"), with no
 * `{{count, number}}` in ~90 strings. With `alwaysFormat` i18next calls this
 * for every value; only a numeric `count` changes, anything else (a year, an
 * amount already formatted, a name) is returned as it was given. The plural
 * form is still chosen from the number, before formatting.
 *
 * This replaces i18next's built-in formatter, so a named format in a string
 * (`{{value, number}}`) would print the raw value: en.json has none, and
 * __tests__/unit/i18n/index.countFormat.test.ts fails if one is added.
 */
const ignore = (): void => undefined;
const countFormatter: FormatterModule = {
  type: 'formatter',
  // No named formats (see above), so there is nothing to set up or register.
  init: ignore,
  add: ignore,
  addCached: ignore,
  // `value` is typed by i18next's FormatFunction. Anything but a numeric count goes back untouched, even
  // undefined: i18next itself then reports a missing value as it always has.
  format: (value, _format, _lng, options) =>
    options?.['interpolationkey'] === 'count' && typeof value === 'number' ? formatNumber(value) : value,
};

// Bundled resources only (no backend), so init cannot reject.
void i18n
  .use(initReactI18next)
  .use(countFormatter)
  .init({
    resources,
    // Honour a persisted user override; initialising from the device locale
    // alone silently reverted the user's language choice on every cold start.
    lng: getFormatLocale().split('-')[0],
    fallbackLng: 'en',
    interpolation: {escapeValue: false, alwaysFormat: true},
    react: {useSuspense: false},
  });

/** Saves the user's locale choice (null = device) and switches the app to it. */
export const applyLocaleOverride = (locale: string | null): void => {
  void i18n.changeLanguage(setLocaleOverride(locale));
};

export {i18n};
