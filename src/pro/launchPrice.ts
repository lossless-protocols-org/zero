import {toDayKey} from '../domain/dates';

/**
 * The launch price of the yearly plan (pricing change 2026-12-13,
 * handbook/blueprint/ZERO_3.0_DECISIONS.md §2): sold to everyone until the
 * end of 31 January 2027, the whole of that day wherever the reader is. The
 * stores apply it and keep it while the buyer stays subscribed; the app only
 * says until when, and never computes or shows a price of its own.
 *
 * This is the one instant it is over everywhere: the close of 31 January in
 * the latest zone on Earth, UTC−12 (2027-02-01T12:00:00.000Z). The store
 * offers end at the same instant. Earlier zones end sooner, at their own
 * midnight after the last day (`isLaunchPriceOn`), so the sheet names the
 * same day for everyone (`launchPriceLastDay`). A test pins the value.
 * @internal Read outside this file only by its tests.
 */
export const LAUNCH_PRICE_ENDS_ON_MS: number = Date.UTC(2027, 1, 1, 12);

/** UTC−12 is 12 hours behind UTC: the end instant is that zone's midnight after the last day. */
const LATEST_ZONE_BEHIND_UTC_MS = 12 * 60 * 60 * 1000;

/**
 * The last day of the launch price, 'YYYY-MM-DD' ("2027-01-31"), the same in every zone; null
 * without an end. The day before the end instant's date in UTC−12.
 */
export const launchPriceLastDay = (endsOnMs: number | null = LAUNCH_PRICE_ENDS_ON_MS): string | null =>
  endsOnMs === null ? null : new Date(endsOnMs - LATEST_ZONE_BEHIND_UTC_MS - 1).toISOString().slice(0, 10);

/**
 * Whether the sheet says the yearly price is the launch price: before the end instant, and while
 * the local day is not past the last day. Never without an end. Anyone may see it: it chooses
 * no product and no price.
 */
export const isLaunchPriceOn = (nowMs: number, endsOnMs: number | null = LAUNCH_PRICE_ENDS_ON_MS): boolean => {
  const lastDay = launchPriceLastDay(endsOnMs);
  return endsOnMs !== null && lastDay !== null && nowMs < endsOnMs && toDayKey(new Date(nowMs)) <= lastDay;
};
