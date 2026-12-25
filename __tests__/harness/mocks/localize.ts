/**
 * Runner-agnostic mock for `react-native-localize`.
 *
 * Registered as the module implementation by BOTH test runners:
 * - jest: `jest.mock('react-native-localize', ...)` in jest.setup.js
 * - bun:  `mock.module('react-native-localize', ...)` in bun-preload.ts
 *
 * Tests import the setters directly (same module instance as the mock) to
 * change the simulated device locale. Remember that src/platform/locale.ts
 * caches the first read — call its invalidateLocaleCache() after switching.
 */

export interface MockLocale {
  languageTag: string;
  languageCode: string;
  countryCode: string;
  isRTL: boolean;
}

const DEFAULT_LOCALES: MockLocale[] = [{languageTag: 'en-US', languageCode: 'en', countryCode: 'US', isRTL: false}];

let locales: MockLocale[] = DEFAULT_LOCALES;
let numberFormatSettings = {decimalSeparator: '.', groupingSeparator: ','};
const DEFAULT_CURRENCIES = ['USD'];
let currencies: string[] | (() => string[]) = DEFAULT_CURRENCIES;

export const getLocales = (): MockLocale[] => locales;

/** The device REGION (iOS: Settings > Region), which may differ from the language tag's ("en-US" in India). */
let country: string | null = null;

export const getCountry = (): string => country ?? locales[0]?.countryCode ?? 'US';

/** Sets the simulated device region apart from the language tag; null follows the first locale. */
export const setMockCountry = (next: string | null): void => {
  country = next;
};

export const getCurrencies = (): string[] => (typeof currencies === 'function' ? currencies() : currencies);

/** The currencies the simulated OS lists, or a function (one that throws: a failed native call). */
export const setMockCurrencies = (next: string[] | (() => string[])): void => {
  currencies = next;
};

export const getNumberFormatSettings = () => numberFormatSettings;

/** The phone's 24-hour switch (iOS: Settings > General > Date & Time; Android: Use 24-hour format). */
let clock24 = false;

export const uses24HourClock = (): boolean => clock24;

export const setMockUses24HourClock = (next: boolean): void => {
  clock24 = next;
};

export const setMockLocales = (next: MockLocale[]): void => {
  locales = next;
};

export const setMockNumberFormatSettings = (next: {decimalSeparator: string; groupingSeparator: string}): void => {
  numberFormatSettings = next;
};

export const resetLocalizeMock = (): void => {
  locales = DEFAULT_LOCALES;
  country = null;
  currencies = DEFAULT_CURRENCIES;
  clock24 = false;
  numberFormatSettings = {decimalSeparator: '.', groupingSeparator: ','};
};
