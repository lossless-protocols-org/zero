/**
 * Ruling A1 (fix run F1; F113, F114): a check is the balance at the moment it
 * was made. A row dated on the check's day counts after it only when both
 * were made on that day (device-local date of createdAt) and the row later;
 * every other row on or before its day is inside the check. Checked case by
 * case, then against a replay that walks each day's events in the order they
 * were made on random histories.
 */
import fc from 'fast-check';
import {
  balanceOn,
  compareCheckpoints,
  countsAfterCheck,
  effectiveGap,
  madeAfterWindow,
  movementOf,
  openingAtStart,
  startOfLocalDay,
  type CheckpointPoint,
  type FlowsBetween,
  type Opening,
} from '../../../src/domain/positions';
import {epochFromIsoDate} from '../../../src/domain/isoEpoch';
import {isLegacyStamp} from '../../../src/domain/positions';
import {shiftIsoDay} from '../../../src/domain/dates';

interface Row {
  day: string;
  units: number;
  createdAt: number;
}

const HOUR = 3_600_000;
const at = (day: string, hour: number) => startOfLocalDay(day) + hour * HOUR;

const flowsOf =
  (rows: readonly Row[]): FlowsBetween =>
  (after, upTo) =>
    rows.filter(row => (after === null || row.day > after) && row.day <= upTo).reduce((sum, row) => sum + row.units, 0);

const cp = (date: string, balanceUnits: number, createdAt: number, id = `${date}-${createdAt}`): CheckpointPoint => ({
  id,
  date,
  balanceUnits,
  createdAt,
  kind: 'adjustment',
});

/** What netWorthService reads for each check: the rows of its day made after it. */
const withAfter = (ordered: readonly CheckpointPoint[], rows: readonly Row[]): CheckpointPoint[] =>
  ordered.map(c => ({
    ...c,
    afterUnits: rows
      .filter(r => countsAfterCheck(c, {date: r.day, createdAt: r.createdAt}))
      .reduce((s, r) => s + r.units, 0),
  }));

const madeOn = (day: string, createdAt: number) =>
  createdAt >= startOfLocalDay(day) && createdAt < startOfLocalDay(shiftIsoDay(day, 1));

/**
 * The replay: each day's events in the order they were made. A row not made
 * on its own day goes first (inside any check of that day); a check not made
 * on its own day goes last (the end of its day); on a tie a row goes before a
 * check, since a row counts after a check only when made strictly later.
 * A legacy stamp (the date read as UTC) is never made on its day. In UTC+14
 * 14:00 on a day is exactly that stamp, which the generator can hit.
 */
const replay = (rows: readonly Row[], checkpoints: readonly CheckpointPoint[], opening: Opening, asOf: string) => {
  const days = [...new Set([...rows.map(r => r.day), ...checkpoints.map(c => c.date)])].filter(d => d <= asOf).sort();
  let running = opening.units;
  for (const day of days) {
    const events = [
      ...rows
        .filter(r => r.day === day)
        .map(r => ({
          key: madeOn(day, r.createdAt) && !isLegacyStamp(r.day, r.createdAt) ? r.createdAt : -Infinity,
          tie: 0,
          order: 0,
          apply: (b: number) => b + r.units,
        })),
      ...[...checkpoints]
        .filter(c => c.date === day)
        .sort(compareCheckpoints)
        .map((c, order) => ({
          key: madeOn(day, c.createdAt) && !isLegacyStamp(c.date, c.createdAt) ? c.createdAt : Infinity,
          tie: 1,
          order,
          apply: () => c.balanceUnits,
        })),
    ].sort((a, b) => (a.key !== b.key ? (a.key < b.key ? -1 : 1) : a.tie - b.tie || a.order - b.order));
    for (const event of events) {
      running = event.apply(running);
    }
  }
  return running;
};

describe('madeAfterWindow and countsAfterCheck', () => {
  const D = '2026-11-10';

  it('a row made after the check on the same day still counts', () => {
    const check = cp(D, 1000, at(D, 9));
    expect(madeAfterWindow(check)).toEqual({day: D, from: at(D, 9), to: startOfLocalDay('2026-11-11')});
    expect(countsAfterCheck(check, {date: D, createdAt: at(D, 10)})).toBe(true);
    expect(countsAfterCheck(check, {date: `${D}T07:00:00`, createdAt: at(D, 23.5)})).toBe(true);
  });

  it('a row made before the check, or at the same moment, is inside it', () => {
    const check = cp(D, 1000, at(D, 9));
    expect(countsAfterCheck(check, {date: D, createdAt: at(D, 8)})).toBe(false);
    expect(countsAfterCheck(check, {date: D, createdAt: at(D, 9)})).toBe(false);
  });

  it('a row back-dated onto the checked day (made the next day) is inside the check', () => {
    expect(countsAfterCheck(cp(D, 1000, at(D, 9)), {date: D, createdAt: at('2026-11-11', 8)})).toBe(false);
  });

  it('a back-dated check (made on a later day) is the balance at the end of its day', () => {
    const check = cp(D, 1000, at('2026-11-12', 9));
    expect(madeAfterWindow(check)).toBeNull();
    expect(countsAfterCheck(check, {date: D, createdAt: at('2026-11-12', 10)})).toBe(false);
  });

  it("the account form's starting count is the balance at the end of its day", () => {
    expect(madeAfterWindow(cp(D, 1000, Number.MIN_SAFE_INTEGER))).toBeNull();
  });

  it('a row of another day never counts after the check', () => {
    expect(countsAfterCheck(cp(D, 1000, at(D, 9)), {date: '2026-11-11', createdAt: at(D, 10)})).toBe(false);
  });

  it('a legacy row, stamped from its date at upgrade or restore, is inside a check made late that day', () => {
    // v5 rows get created_at from their date read as UTC (domain/isoEpoch). In any zone from UTC−12 to
    // UTC+14 that is before 23:00 local on its day or on an earlier day, so a check made at 23:00 holds it.
    const legacy = epochFromIsoDate(D) ?? NaN;
    expect(countsAfterCheck(cp(D, 1000, at(D, 23)), {date: D, createdAt: legacy})).toBe(false);
  });

  // A1 keeps legacy balances in every zone: a stamp from the row's own date is never "made after".
  // In Kolkata a check at 01:00 is before 00:00 UTC (05:30 local), and 12:00 UTC is 17:30 local.
  it('a legacy row is inside even a check made early that day, with or without a time', () => {
    const early = cp(D, 1000, at(D, 1));
    expect(countsAfterCheck(early, {date: D, createdAt: epochFromIsoDate(D) ?? NaN})).toBe(false);
    const withTime = `${D}T12:00:00`;
    expect(countsAfterCheck(early, {date: withTime, createdAt: epochFromIsoDate(withTime) ?? NaN})).toBe(false);
    // A row made a moment after that stamp is not legacy: it counts after the check as any row does.
    expect(countsAfterCheck(early, {date: D, createdAt: at(D, 1) + 1})).toBe(true);
  });

  it('a legacy check, stamped from its date, is the end of its day', () => {
    expect(madeAfterWindow(cp(D, 1000, epochFromIsoDate(D) ?? NaN))).toBeNull();
  });

  it('the opening count is ordered first of its day but made when the account was (madeAt)', () => {
    const opening: CheckpointPoint = {...cp(D, 1000, Number.MIN_SAFE_INTEGER, 'start:a'), madeAt: at(D, 9)};
    expect(madeAfterWindow(opening)).toEqual({day: D, from: at(D, 9), to: startOfLocalDay(shiftIsoDay(D, 1))});
    expect(countsAfterCheck(opening, {date: D, createdAt: at(D, 10)})).toBe(true);
    expect(madeAfterWindow({...opening, madeAt: at(shiftIsoDay(D, 1), 9)})).toBeNull();
  });
});

describe('balances under A1', () => {
  const D = '2026-11-10';

  it('a move out made after the check of its day lowers the balance; one made before it does not', () => {
    const rows: Row[] = [
      {day: D, units: -300, createdAt: at(D, 8)},
      {day: D, units: -100, createdAt: at(D, 10)},
    ];
    const ordered = withAfter([cp(D, 1000, at(D, 9))], rows);
    expect(balanceOn(ordered, {units: 0}, flowsOf(rows), D)).toBe(900);
    expect(balanceOn(ordered, {units: 0}, flowsOf(rows), '2026-11-30')).toBe(900);
  });

  it("a check's gap leaves out the rows of its day made after it", () => {
    const rows: Row[] = [
      {day: '2026-11-01', units: 1000, createdAt: at('2026-11-01', 9)},
      {day: D, units: -100, createdAt: at(D, 10)},
    ];
    const ordered = withAfter([cp(D, 950, at(D, 9))], rows);
    expect(effectiveGap(ordered, 0, {units: 0}, flowsOf(rows))).toBe(-50);
  });

  it('a starting count made on its day: rows made after it that day are not in the Opening amount', () => {
    const rows: Row[] = [
      {day: D, units: -200, createdAt: at(D, 8)},
      {day: D, units: -100, createdAt: at(D, 10)},
    ];
    const [count] = withAfter([cp(D, 1000, at(D, 9))], rows);
    const opening = openingAtStart((count?.balanceUnits ?? 0) + (count?.afterUnits ?? 0), flowsOf(rows)(null, D));
    expect(opening).toBe(1200);
  });

  const day = fc.integer({min: 1, max: 12}).map(d => `2026-11-${String(d).padStart(2, '0')}`);
  // Hours from the start of the day: some the day before (made early), some the day after (back-dated).
  const rowHour = fc.integer({min: -3, max: 30});
  const checkHour = fc.integer({min: 0, max: 30});

  it('agrees with the replay in the order things were made, and end − start = flows + gaps', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({day, units: fc.integer({min: -1e9, max: 1e9}), hour: rowHour}), {maxLength: 30}),
        fc.array(fc.record({date: day, balanceUnits: fc.integer({min: -1e9, max: 1e9}), hour: checkHour}), {
          maxLength: 6,
        }),
        fc.record({units: fc.integer({min: -1e9, max: 1e9})}),
        day,
        day,
        (rawRows, rawChecks, opening, a, b) => {
          const rows = rawRows.map(r => ({day: r.day, units: r.units, createdAt: at(r.day, r.hour)}));
          const ordered = withAfter(
            rawChecks
              // A legacy check (stamped from its date) predates every check made since the upgrade, so it
              // never shares a day with one; it has its own case above. Moved off the stamp by 1 ms.
              .map((c, i) => {
                const made = at(c.date, c.hour);
                return cp(c.date, c.balanceUnits, isLegacyStamp(c.date, made) ? made + 1 : made, `c${i}`);
              })
              .sort(compareCheckpoints),
            rows,
          );
          const [after, upTo] = a <= b ? [a, b] : [b, a];
          expect(balanceOn(ordered, opening, flowsOf(rows), upTo)).toBe(replay(rows, ordered, opening, upTo));
          const m = movementOf(ordered, opening, flowsOf(rows), after, upTo);
          expect(m.end - m.start).toBe(m.flows + m.revaluations + m.adjustments);
          expect(m.start).toBe(replay(rows, ordered, opening, after));
        },
      ),
      {numRuns: 500},
    );
  });
});
