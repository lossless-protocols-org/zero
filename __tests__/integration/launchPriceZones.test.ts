/**
 * The launch price (pricing change 2026-12-13) runs "until 31 January 2027" for everyone, the
 * whole of that day where the reader is, and the purchase sheet names that day in every zone.
 * LAUNCH_PRICE_ENDS_ON_MS is the close of 31 January in the latest zone, UTC−12
 * (2027-02-01T12:00:00.000Z, the store offers' end), and each zone ends sooner at its own
 * midnight after the 31st (isLaunchPriceOn). An end at midnight UTC would have ended it at
 * 16:00 on 31 January in Los Angeles.
 *
 * A jest process cannot change its own time zone (see zoneMove.test.ts), so each zone runs
 * the app's own code in a child `bun` process with TZ set, and reports its offset so the test
 * fails if the zone did not take. The date line goes the way UpgradeSheet's formatDisplayDate
 * does (domain/dates parseDate, then Intl), since the full formatter needs react-native-localize.
 */
import {spawnSync} from 'node:child_process';
import {fromRoot} from '../harness/paths';

const src = (file: string) => JSON.stringify(fromRoot('src', ...file.split('/')));

const CHILD = `
const {isLaunchPriceOn, launchPriceLastDay, LAUNCH_PRICE_ENDS_ON_MS} = await import(${src('pro/launchPrice.ts')});
const {parseDate} = await import(${src('domain/dates.ts')});
const fmt = new Intl.DateTimeFormat('en-US', {day: 'numeric', month: 'short', year: 'numeric'});
const at = (y, m, d, h, min, s, ms) => new Date(y, m - 1, d, h, min, s, ms).getTime();
console.log(JSON.stringify({
  offset: new Date(at(2027, 1, 31, 12, 0, 0, 0)).getTimezoneOffset(),
  sheetDate: fmt.format(parseDate(launchPriceLastDay()).toDate()),
  at31Afternoon: isLaunchPriceOn(at(2027, 1, 31, 17, 0, 0, 0)),
  at31Last: isLaunchPriceOn(at(2027, 1, 31, 23, 59, 59, 999)),
  atFeb1Start: isLaunchPriceOn(at(2027, 2, 1, 0, 0, 0, 0)),
  atFeb1Noon: isLaunchPriceOn(at(2027, 2, 1, 12, 0, 0, 0)),
  atInstant: isLaunchPriceOn(LAUNCH_PRICE_ENDS_ON_MS),
  localFeb1Start: at(2027, 2, 1, 0, 0, 0, 0),
}));
`;

interface Side {
  offset: number;
  sheetDate: string;
  at31Afternoon: boolean;
  at31Last: boolean;
  atFeb1Start: boolean;
  atFeb1Noon: boolean;
  atInstant: boolean;
  localFeb1Start: number;
}

const runIn = (zone: string): Side => {
  const result = spawnSync('bun', ['-e', CHILD], {env: {...process.env, TZ: zone}, encoding: 'utf8'});
  if (result.status !== 0) {
    throw new Error(`bun in ${zone} failed: ${result.stderr}`);
  }
  // The child prints exactly one JSON line of this shape.
  return JSON.parse(result.stdout.trim().split('\n').pop() ?? '') as Side;
};

const END = Date.UTC(2027, 1, 1, 12);

it('Los Angeles: the sheet names 31 January, and the price runs to the end of it local', () => {
  const la = runIn('America/Los_Angeles');
  expect(la.offset).toBe(480); // PST: the zone took
  expect(la.sheetDate).toBe('Jan 31, 2027');
  expect(la.at31Afternoon).toBe(true); // already 1 February in UTC, still the 31st here
  expect(la.at31Last).toBe(true);
  expect(la.atFeb1Start).toBe(false);
});

it('Kolkata: the sheet names 31 January, and it ends at local midnight, not at 17:30 on 1 February', () => {
  const kolkata = runIn('Asia/Kolkata');
  expect(kolkata.offset).toBe(-330);
  expect(kolkata.sheetDate).toBe('Jan 31, 2027');
  expect(kolkata.at31Last).toBe(true);
  expect(kolkata.atFeb1Start).toBe(false);
  expect(kolkata.atFeb1Noon).toBe(false); // before the global instant, but 1 February here
});

it('the last zone (UTC−12) ends exactly at the instant; the first (UTC+14) gets all of the 31st', () => {
  const last = runIn('Etc/GMT+12');
  expect(last.offset).toBe(720);
  expect(last.localFeb1Start).toBe(END);
  expect(last.at31Last).toBe(true);
  expect(last.atFeb1Start).toBe(false);
  expect(last.sheetDate).toBe('Jan 31, 2027');
  const first = runIn('Pacific/Kiritimati');
  expect(first.offset).toBe(-840);
  expect(first.at31Last).toBe(true);
  expect(first.atFeb1Start).toBe(false);
  expect(first.sheetDate).toBe('Jan 31, 2027');
});

it('at the instant the launch price is over, whatever zone the device is in', () => {
  for (const zone of ['America/Los_Angeles', 'Asia/Kolkata', 'Etc/GMT+12', 'Pacific/Kiritimati', 'UTC']) {
    expect(runIn(zone).atInstant).toBe(false);
  }
});
