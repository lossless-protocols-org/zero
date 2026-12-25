import {AppState} from 'react-native';
import {getCurrencies, getLocales} from 'react-native-localize';
import {createMmkvPreference, optionalString} from './mmkvPreference';
import {appendErrorLog} from './errorLog';

// getFormatLocale runs on every formatAmount (twice per list row), so the
// override is cached (S5, v2.7.1); setLocaleOverride is the only writer.
const localeOverride = createMmkvPreference('user_locale_override', optionalString, null);

interface DeviceLocaleInfo {
  languageTag: string;
  languageCode: string;
  countryCode: string;
  isRTL: boolean;
}

let cachedLocaleInfo: DeviceLocaleInfo | null = null;

/**
 * Returns the device's primary locale info from OS settings.
 * Cached until zero next comes to the foreground (below), or a locale is chosen in Settings.
 */
export const getDeviceLocaleInfo = (): DeviceLocaleInfo => {
  if (cachedLocaleInfo) return cachedLocaleInfo;

  try {
    const [primary] = getLocales();
    if (primary) {
      cachedLocaleInfo = {
        languageTag: primary.languageTag,
        languageCode: primary.languageCode,
        countryCode: primary.countryCode ?? '',
        isRTL: primary.isRTL,
      };
      return cachedLocaleInfo;
    }
  } catch (error) {
    // The native module failed: every number and date falls back to en-US,
    // which is visible but would be unexplained without this line (audit §3.13).
    appendErrorLog(error, false);
  }

  cachedLocaleInfo = {
    languageTag: 'en-US',
    languageCode: 'en',
    countryCode: 'US',
    isRTL: false,
  };
  return cachedLocaleInfo;
};

// B139 (FMT-108): the phone's language or region can change while zero stays in memory, and only
// while it is in the background. Each return to the foreground drops the cached device locale, so
// the next format reads the OS once; the override is zero's own and only its setter changes it.
AppState.addEventListener('change', state => {
  if (state === 'active') {
    cachedLocaleInfo = null;
  }
});

/**
 * The currency the device is set to (ISO 4217), or null when the OS lists
 * none or the native call fails (logged). A local read, sent nowhere: the
 * currency pickers put it first (design audit 2026-12, O6).
 */
export const getDeviceCurrencyCode = (): string | null => {
  try {
    return getCurrencies()[0] ?? null;
  } catch (error) {
    appendErrorLog(error, false);
    return null;
  }
};

/** Drops the cached device locale and the cached override; the next read goes to the OS and MMKV. @internal test */
export const invalidateLocaleCache = (): void => {
  cachedLocaleInfo = null;
  localeOverride.invalidate();
};

/**
 * Returns the locale to use for number/currency formatting.
 * Priority: user override (Settings) > device OS locale
 *
 * BCP-47 language tag (e.g., "en-US", "ru-RU", "hu-HU", "hi-IN")
 */
export const getFormatLocale = (): string => {
  return localeOverride.get() ?? getDeviceLocaleInfo().languageTag;
};

/**
 * Persists a locale override (null = follow the device) and returns the
 * language code to switch to. Applying it is src/i18n's job
 * (`applyLocaleOverride`), so this file stays free of i18next and dateUtils.
 */
export const setLocaleOverride = (locale: string | null): string => {
  localeOverride.set(locale);
  cachedLocaleInfo = null;
  return (locale && locale.split('-')[0]) || getDeviceLocaleInfo().languageCode;
};
