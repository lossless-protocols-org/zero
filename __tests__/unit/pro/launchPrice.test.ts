/**
 * The launch price of the yearly plan (pricing change 2026-12-13, ZERO_3.0_DECISIONS.md §2):
 * sold to everyone until the end of 31 January 2027, the whole of that day wherever the reader
 * is. The stores apply the price and keep it while the buyer stays subscribed; the app only
 * says until when. It never computes a price.
 */
import {isLaunchPriceOn, LAUNCH_PRICE_ENDS_ON_MS, launchPriceLastDay} from '../../../src/pro/launchPrice';

// The close of 1 March 2027 in UTC−12, the shape LAUNCH_PRICE_ENDS_ON_MS has: last day 1 March.
const ENDS = Date.UTC(2027, 2, 2, 12);

// Change this line only with the constant and the store offers (zones: launchPriceZones.test.ts).
it('ends at 2027-02-01T12:00:00.000Z, the close of 31 January everywhere', () => {
  expect(LAUNCH_PRICE_ENDS_ON_MS).toBe(Date.UTC(2027, 1, 1, 12));
  expect(new Date(LAUNCH_PRICE_ENDS_ON_MS).toISOString()).toBe('2027-02-01T12:00:00.000Z');
});

describe('launchPriceLastDay', () => {
  it('names 31 January 2027 for the shipped end, with no argument', () => {
    expect(launchPriceLastDay()).toBe('2027-01-31');
  });
  it('names the day before the end instant in UTC−12', () => {
    expect(launchPriceLastDay(ENDS)).toBe('2027-03-01');
  });
  it('names no day when there is no end', () => {
    expect(launchPriceLastDay(null)).toBeNull();
  });
});

// The end instant is the close of the last day in UTC−12, and each zone ends at its own
// midnight after that day. That zone-by-zone edge is pinned in
// __tests__/integration/launchPriceZones.test.ts (a jest process cannot change zone).
describe('isLaunchPriceOn', () => {
  it('is on for everyone before the last day is over, with no check of who installed when', () => {
    expect(isLaunchPriceOn(Date.UTC(2027, 0, 10), ENDS)).toBe(true);
    expect(isLaunchPriceOn(new Date(2027, 2, 1, 12).getTime(), ENDS)).toBe(true);
  });

  it('is over at the end instant in any zone, and on the day after the last day', () => {
    expect(isLaunchPriceOn(ENDS, ENDS)).toBe(false);
    expect(isLaunchPriceOn(ENDS + 1, ENDS)).toBe(false);
    // Noon on 2 March in this zone: the day after the last day, before the instant in the west.
    expect(isLaunchPriceOn(new Date(2027, 2, 2, 12).getTime(), ENDS)).toBe(false);
  });

  it('is off with no end: a launch price never runs without an end', () => {
    expect(isLaunchPriceOn(Date.UTC(2027, 0, 10), null)).toBe(false);
  });

  it('with the constant as it ships: on at launch and through January, off from 1 February', () => {
    expect(isLaunchPriceOn(Date.UTC(2026, 11, 25))).toBe(true);
    expect(isLaunchPriceOn(Date.UTC(2027, 0, 30, 12))).toBe(true);
    expect(isLaunchPriceOn(Date.UTC(2027, 1, 1, 12))).toBe(false);
    expect(isLaunchPriceOn(Date.UTC(2027, 5, 1))).toBe(false);
  });
});
