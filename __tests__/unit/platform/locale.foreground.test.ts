/**
 * B139 (FMT-108): the phone's language or region changed while zero stayed in
 * memory. The device locale is cached (getFormatLocale runs on every
 * formatAmount), and nothing dropped the cache, so numbers and dates kept the
 * old form until zero was killed. A return to the foreground drops it: the
 * next format reads the OS once, and the ones after it read the cache.
 */
import {AppState} from 'react-native';
import * as localize from '../../harness/mocks/localize';

let toForeground: ((state: string) => void) | undefined;
jest.spyOn(AppState, 'addEventListener').mockImplementation((type, listener) => {
  if (type === 'change') {
    // AppState's change listener takes the new state; the test sends 'active' and 'background'.
    toForeground = listener as (state: string) => void;
  }
  // Only `remove` is ever called on a subscription.
  return {remove: () => undefined} as ReturnType<typeof AppState.addEventListener>;
});
// Loaded after the spy above: locale.ts listens from the moment it is loaded.
const locale = jest.requireActual<typeof import('../../../src/platform/locale')>('../../../src/platform/locale');
const currencyLocale = jest.requireActual<typeof import('../../../src/platform/currencyLocale')>(
  '../../../src/platform/currencyLocale',
);

const INDIA = {languageTag: 'en-IN', languageCode: 'en', countryCode: 'IN', isRTL: false};
const GERMANY = {languageTag: 'de-DE', languageCode: 'de', countryCode: 'DE', isRTL: false};

afterEach(() => {
  localize.resetLocalizeMock();
  locale.invalidateLocaleCache();
  jest.restoreAllMocks();
});

it('listens for the app coming to the foreground', () => {
  expect(toForeground).toBeDefined();
});

it('FMT-108 a locale changed while zero was in the background is read on the return, with no restart', () => {
  localize.setMockLocales([INDIA]);
  locale.invalidateLocaleCache();
  expect(locale.getFormatLocale()).toBe('en-IN');
  expect(currencyLocale.getEffectiveLocaleForCurrency('INR')).toBe('en-IN');

  toForeground?.('background');
  localize.setMockLocales([GERMANY]);
  // Still in the background: nothing reads the OS.
  expect(locale.getFormatLocale()).toBe('en-IN');
  toForeground?.('active');
  expect(locale.getFormatLocale()).toBe('de-DE');
  expect(locale.getDeviceLocaleInfo()).toMatchObject({languageCode: 'de', countryCode: 'DE'});
  expect(currencyLocale.getEffectiveLocaleForCurrency('EUR')).toBe('de-DE');
});

it('reads the OS once per return, not on every format call', () => {
  localize.setMockLocales([INDIA]);
  toForeground?.('active');
  const reads = jest.spyOn(localize, 'getLocales');
  for (let i = 0; i < 100; i++) {
    locale.getFormatLocale();
  }
  expect(reads).toHaveBeenCalledTimes(1);
});

it('keeps a locale chosen in Settings over the changed device locale', () => {
  localize.setMockLocales([INDIA]);
  locale.setLocaleOverride('fr-FR');
  localize.setMockLocales([GERMANY]);
  toForeground?.('active');
  expect(locale.getFormatLocale()).toBe('fr-FR');
  locale.setLocaleOverride(null);
  expect(locale.getFormatLocale()).toBe('de-DE');
});
