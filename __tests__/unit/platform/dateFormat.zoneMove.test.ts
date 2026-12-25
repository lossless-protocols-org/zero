/**
 * A-22 (W8 Android final pass, 2026-12-13): after the phone's time zone moved
 * while zero was in the background, a warm return showed every row's date in
 * the old zone ("29 Nov" for a 30 Nov entry). An Intl.DateTimeFormat fixes its
 * zone when it is made (on Hermes; Node's V8 follows a TZ change, so the stale
 * zone itself is proven on the device), and the display formatters were kept
 * for good. forgetDisplayDateFormatters drops them; the day clock calls it
 * (see ui/hooks/useFreshWhileFocused.zoneMove.test.tsx).
 */
import {forgetDisplayDateFormatters, formatDisplayDate} from '../../../src/platform/dateFormat';

afterEach(() => jest.restoreAllMocks());

it('makes the formatter again after the cache is forgotten, and only then', () => {
  const made = jest.spyOn(Intl, 'DateTimeFormat');
  forgetDisplayDateFormatters();
  expect(formatDisplayDate('2026-11-30', 'date', 'en-GB')).toBe('30 Nov 2026');
  expect(formatDisplayDate('2026-12-01', 'date', 'en-GB')).toBe('1 Dec 2026');
  expect(made).toHaveBeenCalledTimes(1);
  forgetDisplayDateFormatters();
  expect(formatDisplayDate('2026-11-30', 'date', 'en-GB')).toBe('30 Nov 2026');
  expect(made).toHaveBeenCalledTimes(2);
});
