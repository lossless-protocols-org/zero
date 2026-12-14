/**
 * Launch item A-22, the code half: an entry added at 23:30 local on the last
 * day of a month stays on that day, in that month's day group and in that
 * month's total after the phone's time zone moves 13 hours ahead. The device
 * half (native date pickers, the widget) is a device walk.
 *
 * A jest process cannot change its own time zone (setting process.env.TZ
 * inside a test does not move Date's offset here), so each side runs the
 * app's own date code in a child `bun` process with TZ set: first in
 * Los Angeles (UTC-8 in January) with the clock at 23:30 on 31 January, then
 * in Karachi (UTC+5), 13 hours ahead. Each side reports its offset, so the
 * test fails if the zone did not really move.
 */
import {spawnSync} from 'node:child_process';
import {fromRoot} from '../harness/paths';
import {groupExpensesByDay} from '../../src/ui/groupExpensesByDay';

const src = (file: string) => JSON.stringify(fromRoot('src', ...file.split('/')));

/** 23:30 on 31 January 2026 in Los Angeles (UTC-8): 07:30 UTC on 1 February. */
const ADDED_AT_MS = Date.UTC(2026, 1, 1, 7, 30);

const CHILD = `
const fixed = Number(process.env.ZERO_NOW_MS);
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...args) { if (args.length === 0) { super(fixed); } else { super(...args); } }
  static now() { return fixed; }
}
globalThis.Date = FixedDate;
const {getISODateTime, toDayKey} = await import(${src('domain/dates.ts')});
const {periodFor, periodKeyOf, periodHas} = await import(${src('domain/period.ts')});
const stored = process.env.ZERO_STORED || getISODateTime();
const rows = [
  {date: stored, amount: 250},
  {date: '2026-01-31T09:00:00', amount: 100},
  {date: '2026-02-01T00:10:00', amount: 40},
];
const january = periodFor('2026-01');
// The data layer counts a month as the lexical range [start, next) over the stored text (expenseDateRange.ts periodClauses).
const januaryTotal = rows.filter(r => r.date >= january.start && r.date < january.next).reduce((s, r) => s + r.amount, 0);
console.log(JSON.stringify({
  offset: new Date().getTimezoneOffset(),
  stored,
  day: toDayKey(stored),
  periodKey: periodKeyOf(stored),
  inJanuary: periodHas(january, toDayKey(stored)),
  // Home's day groups key each row by toDayKey (ui/groupExpensesByDay.ts, checked against it below).
  days: rows.map(r => toDayKey(r.date)),
  januaryTotal,
}));
`;

interface Side {
  offset: number;
  stored: string;
  day: string;
  periodKey: string;
  inJanuary: boolean;
  days: string[];
  januaryTotal: number;
}

const runIn = (zone: string, nowMs: number, stored = ''): Side => {
  const result = spawnSync('bun', ['-e', CHILD], {
    env: {...process.env, TZ: zone, ZERO_NOW_MS: String(nowMs), ZERO_STORED: stored},
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`bun in ${zone} failed: ${result.stderr}`);
  }
  // The child prints exactly one JSON line of this shape.
  return JSON.parse(result.stdout.trim().split('\n').pop() ?? '') as Side;
};

it('an entry added at 23:30 on the last day of a month stays on that day and in that month after a 13-hour move', () => {
  const before = runIn('America/Los_Angeles', ADDED_AT_MS);
  // Opened again five hours later, with the phone now 13 hours further ahead.
  const after = runIn('Asia/Karachi', ADDED_AT_MS + 5 * 3_600_000, before.stored);

  // The zone really moved: 13 hours further ahead (getTimezoneOffset is minutes behind UTC).
  expect(before.offset - after.offset).toBe(780);

  expect(before.stored).toBe('2026-01-31T23:30:00');
  for (const side of [before, after]) {
    expect(side.day).toBe('2026-01-31');
    expect(side.periodKey).toBe('2026-01');
    expect(side.inJanuary).toBe(true);
    expect(side.januaryTotal).toBe(350);
  }
  expect(after.days).toEqual(before.days);
  expect(after.days).toEqual(['2026-01-31', '2026-01-31', '2026-02-01']);
  // Home groups by the same key: the entry sits under 31 January, with the other entry of that day.
  const groups = groupExpensesByDay([
    {date: after.stored},
    {date: '2026-01-31T09:00:00'},
    {date: '2026-02-01T00:10:00'},
  ]);
  expect(groups.map(group => [group.date, group.expenses.length])).toEqual([
    ['2026-02-01', 1],
    ['2026-01-31', 2],
  ]);
});
