/**
 * Positions (R8, R15, R16): an account's balance on a day, the four net-worth
 * lines, and the movement split that the articulation adds up. Checked case
 * by case, then against a replay (a different way of reading the same rules:
 * walk the account's history in order and keep a running balance) on random
 * histories.
 */
import fc from 'fast-check';
import {
  anchorOn,
  articulationOf,
  balanceOn,
  compareCheckpoints,
  effectiveGap,
  gapsOf,
  linesOf,
  movementOf,
  netWorthOf,
  openingAtStart,
  openingBetween,
  partsOf,
  shownParts,
  standingOf,
  type CheckpointPoint,
  type FlowsBetween,
  type Opening,
} from '../../../src/domain/positions';

interface Row {
  day: string;
  units: number;
}

const flowsOf =
  (rows: readonly Row[]): FlowsBetween =>
  (after, upTo) =>
    rows.filter(row => (after === null || row.day > after) && row.day <= upTo).reduce((sum, row) => sum + row.units, 0);

const cp = (date: string, balanceUnits: number, createdAt = 0, id = `${date}-${createdAt}`): CheckpointPoint => ({
  id,
  date,
  balanceUnits,
  createdAt,
  kind: 'adjustment',
});

/** The replay: events in order, a running balance; a checkpoint at the end of its day replaces it. */
const replay = (rows: readonly Row[], checkpoints: readonly CheckpointPoint[], opening: Opening, asOf: string) => {
  const days = [...new Set([...rows.map(r => r.day), ...checkpoints.map(c => c.date)])].filter(d => d <= asOf).sort();
  // The Opening amount is dated at the start (thesis Rule 3): in every balance on every day.
  let running = opening.units;
  for (const day of days) {
    running += rows.filter(r => r.day === day).reduce((s, r) => s + r.units, 0);
    const ofDay = checkpoints.filter(c => c.date === day).sort(compareCheckpoints);
    const last = ofDay[ofDay.length - 1];
    if (last) {
      running = last.balanceUnits;
    }
  }
  return running;
};

describe('balanceOn', () => {
  const rows: Row[] = [
    {day: '2026-10-30', units: -100},
    {day: '2026-11-01', units: 500},
    {day: '2026-11-03', units: -50},
  ];

  it('without a checkpoint: the opening balance plus every row up to the day', () => {
    expect(balanceOn([], {units: 1000}, flowsOf(rows), '2026-11-02')).toBe(1400);
    expect(balanceOn([], {units: 1000}, flowsOf(rows), '2026-11-30')).toBe(1350);
  });

  it('a starting count with a day: the Opening amount is the count less the entries up to that day, dated at the start', () => {
    // Counted 1,400 at the end of 1 Nov; the entries up to then add 400, so 1,000 was there at the start.
    const opening = {units: openingAtStart(1400, flowsOf(rows)(null, '2026-11-01'))};
    expect(opening.units).toBe(1000);
    expect(balanceOn([], opening, flowsOf(rows), '2026-10-29')).toBe(1000);
    expect(balanceOn([], opening, flowsOf(rows), '2026-10-31')).toBe(900);
    expect(balanceOn([], opening, flowsOf(rows), '2026-11-01')).toBe(1400);
  });

  it('a checkpoint not made on its own day is the balance at the end of that day: rows that day and before it no longer count', () => {
    // Ruling A1: a check made on its own day is the balance when it was made (positions.checkOrder.test.ts).
    // createdAt 0 (1970) is not on its day, so this one is the end of its day.
    const ordered = [cp('2026-11-01', 2000)];
    expect(balanceOn(ordered, {units: 1000}, flowsOf(rows), '2026-11-01')).toBe(2000);
    expect(balanceOn(ordered, {units: 1000}, flowsOf(rows), '2026-11-03')).toBe(1950);
    // Before it, the checkpoint does not exist yet.
    expect(balanceOn(ordered, {units: 1000}, flowsOf(rows), '2026-10-31')).toBe(900);
  });

  it('two checkpoints on one day: the one made last is the anchor', () => {
    const ordered = [cp('2026-11-01', 2000, 1), cp('2026-11-01', 3000, 2)].sort(compareCheckpoints);
    expect(anchorOn(ordered, '2026-11-01')?.balanceUnits).toBe(3000);
    expect(balanceOn(ordered, {units: 0}, flowsOf(rows), '2026-11-03')).toBe(2950);
  });

  it('a checkpoint after the start has taken the Opening amount in: it is never brought in again', () => {
    const ordered = [cp('2026-10-30', 0)];
    expect(balanceOn(ordered, {units: 700}, flowsOf(rows), '2026-11-01')).toBe(500);
    expect(balanceOn(ordered, {units: 700}, flowsOf(rows), '2026-10-29')).toBe(700);
  });

  it('agrees with the replay on random histories', () => {
    const day = fc.integer({min: 1, max: 20}).map(d => `2026-11-${String(d).padStart(2, '0')}`);
    fc.assert(
      fc.property(
        fc.array(fc.record({day, units: fc.integer({min: -1e9, max: 1e9})}), {maxLength: 30}),
        fc.array(fc.record({date: day, balanceUnits: fc.integer({min: -1e9, max: 1e9}), createdAt: fc.nat(5)}), {
          maxLength: 5,
        }),
        fc.record({units: fc.integer({min: -1e9, max: 1e9})}),
        day,
        (history, rawCheckpoints, opening, asOf) => {
          const ordered = rawCheckpoints
            .map((c, i) => cp(c.date, c.balanceUnits, c.createdAt, `c${i}`))
            .sort(compareCheckpoints);
          expect(balanceOn(ordered, opening, flowsOf(history), asOf)).toBe(replay(history, ordered, opening, asOf));
        },
      ),
      {numRuns: 500},
    );
  });
});

describe('openingBetween', () => {
  it('the Opening amount is dated at the start: only a range from the start holds it, never a period', () => {
    expect(openingBetween({units: 5}, null)).toBe(5);
    expect(openingBetween({units: 5}, '2026-10-01')).toBe(0);
  });
});

describe('standingOf', () => {
  it('of two counts on one day only the one made last stands', () => {
    const ordered = [cp('2026-11-01', 1, 1), cp('2026-11-01', 2, 2), cp('2026-11-02', 3, 0)].sort(compareCheckpoints);
    expect(standingOf(ordered).map(c => c.balanceUnits)).toEqual([2, 3]);
  });
});

describe('gapsOf: gross Unexplained (thesis S6)', () => {
  it('adds the gaps of standing counts without regard to direction; a count set aside has no gap', () => {
    const rows = flowsOf([{day: '2026-11-01', units: 1000}]);
    // Counted 900 on the 2nd (−100), then 1,050 on the 3rd (+150). A first count of 500 on the 2nd was set aside.
    const ordered = [cp('2026-11-02', 500, 1), cp('2026-11-02', 900, 2), cp('2026-11-03', 1050, 0)].sort(
      compareCheckpoints,
    );
    const gaps = gapsOf(ordered, {units: 0}, rows, null, '2026-11-30');
    expect(gaps.adjustments).toBe(50);
    expect(gaps.grossAdjustments).toBe(250);
    expect(gapsOf(ordered, {units: 0}, rows, '2026-11-02', '2026-11-30').grossAdjustments).toBe(150);
  });
});

describe('partsOf (thesis S5)', () => {
  it('the above-zero and below-zero parts add up to the sum', () => {
    expect(partsOf([500, -200, 0, 300])).toEqual({above: 800, below: -200});
    fc.assert(
      fc.property(fc.array(fc.integer({min: -1e9, max: 1e9})), xs => {
        const {above, below} = partsOf(xs);
        expect(above + below).toBe(xs.reduce((a, b) => a + b, 0));
      }),
    );
  });
});

// FMT-005 (manual-2026-12, the F89 class): in yen Held read ¥220,876 while its parts read "Above zero
// ¥220,877 · below zero ¥0", and Net worth −¥287,124 against ¥220,877 and −¥508,000: each part was
// rounded on its own. Shown parts are rounded to the currency and add up to the shown total.
describe('shownParts (FMT-005)', () => {
  const units = (amount: number) => Math.round(amount * 10_000);
  const roundTo = (x: number, decimals: number) => {
    const step = 10 ** (4 - decimals);
    return Math.sign(x) * Math.round(Math.abs(x) / step) * step + 0;
  };

  it('Held in yen: the parts add up to the ¥220,876 shown, and a part that rounds to nothing is none', () => {
    const shown = shownParts({above: units(220876.85), below: units(-0.4)}, 0);
    expect(shown).toEqual({above: units(220876), below: 0});
  });

  it('Net worth in yen: ¥220,877 and −¥508,001 add up to the −¥287,124 shown', () => {
    const shown = shownParts({above: units(220876.85), below: units(-508000.4)}, 0);
    expect(shown.above + shown.below).toBe(units(-287124));
    expect(shown).toEqual({above: units(220877), below: units(-508001)});
  });

  it('leaves parts that already add up alone', () => {
    expect(shownParts({above: units(500.25), below: units(-200.5)}, 2)).toEqual({
      above: units(500.25),
      below: units(-200.5),
    });
  });

  it('at 0, 2 and 3 decimals the shown parts always add up to the shown sum, each within one step of its own', () => {
    fc.assert(
      fc.property(
        fc.integer({min: 0, max: 1e12}),
        fc.integer({min: -1e12, max: 0}),
        fc.constantFrom(0, 2, 3),
        (above, below, decimals) => {
          const step = 10 ** (4 - decimals);
          const shown = shownParts({above, below}, decimals);
          expect(shown.above + shown.below).toBe(roundTo(above + below, decimals));
          expect(shown.above % step).toBe(0);
          expect(Math.abs(shown.below) % step).toBe(0); // -100 % 100 is -0
          expect(shown.above).toBeGreaterThanOrEqual(0);
          expect(shown.below).toBeLessThanOrEqual(0);
          expect(Math.abs(shown.above - above)).toBeLessThan(step);
          expect(Math.abs(shown.below - below)).toBeLessThan(step);
        },
      ),
    );
  });
});

describe('effectiveGap', () => {
  it('is the gap shown on accepting, and follows a later backdated entry', () => {
    const opening = {units: 0};
    const ordered = [cp('2026-11-05', 1000)];
    expect(effectiveGap(ordered, 0, opening, flowsOf([{day: '2026-11-01', units: 900}]))).toBe(100);
    // An expense of 40 is added on the 3rd, after reconciling: the checkpoint now explains 140.
    const later = flowsOf([
      {day: '2026-11-01', units: 900},
      {day: '2026-11-03', units: -40},
    ]);
    expect(effectiveGap(ordered, 0, opening, later)).toBe(140);
    expect(effectiveGap(ordered, 7, opening, later)).toBe(0);
  });
});

describe('movementOf: end − start is exactly flows + gaps (no Opening term: thesis Result 4)', () => {
  const day = fc.integer({min: 1, max: 28}).map(d => `2026-11-${String(d).padStart(2, '0')}`);
  it('on random histories and periods', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({day, units: fc.integer({min: -1e9, max: 1e9})}), {maxLength: 30}),
        fc.array(
          fc.record({
            date: day,
            balanceUnits: fc.integer({min: -1e9, max: 1e9}),
            createdAt: fc.nat(5),
            kind: fc.constantFrom('revaluation' as const, 'adjustment' as const),
          }),
          {maxLength: 6},
        ),
        fc.record({units: fc.integer({min: -1e9, max: 1e9})}),
        day,
        day,
        (rows, raw, opening, a, b) => {
          const [after, upTo] = a <= b ? [a, b] : [b, a];
          const ordered = raw
            .map((c, i) => ({...cp(c.date, c.balanceUnits, c.createdAt, `c${i}`), kind: c.kind}))
            .sort(compareCheckpoints);
          const m = movementOf(ordered, opening, flowsOf(rows), after, upTo);
          expect(m.end - m.start).toBe(m.flows + m.revaluations + m.adjustments);
          expect(m.end).toBe(replay(rows, ordered, opening, upTo));
          expect(m.start).toBe(replay(rows, ordered, opening, after));
        },
      ),
      {numRuns: 500},
    );
  });
});

describe('net worth lines', () => {
  it('cards and loans below zero are what you owe; overpaid, the lender owes you; an overdraft is your own balance', () => {
    const lines = linesOf(
      [
        {type: 'bank', balanceUnits: 5000},
        {type: 'bank', balanceUnits: -200},
        {type: 'card', balanceUnits: -1500},
        {type: 'card', balanceUnits: 300},
        {type: 'loan', balanceUnits: -2500},
        {type: 'investment', balanceUnits: 9000},
      ],
      [400, -700, 0],
    );
    // In hand 5000 − 200; the overpaid card's 300 is owed to you, never in hand (approved model A2).
    expect(lines).toEqual({cashAndBank: 4800, investments: 9000, owedToYou: 1000, youOwe: 4400});
    expect(netWorthOf(lines)).toBe(4800 + 9000 + 1000 - 4400);
  });

  it('net worth is Σ balances − net debt, whatever the split', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            type: fc.constantFrom(
              'cash' as const,
              'bank' as const,
              'card' as const,
              'investment' as const,
              'other' as const,
            ),
            balanceUnits: fc.integer({min: -1e9, max: 1e9}),
          }),
        ),
        fc.array(fc.integer({min: -1e9, max: 1e9})),
        (accounts, debts) => {
          const total = accounts.reduce((s, a) => s + a.balanceUnits, 0) - debts.reduce((s, d) => s + d, 0);
          expect(netWorthOf(linesOf(accounts, debts))).toBe(total);
        },
      ),
    );
  });
});

describe('articulationOf', () => {
  it('holds only on exact equality', () => {
    // In 150, Out 50: Kept 100; + Value change 20 + Unexplained −5 = 115. No other term.
    const parts = {received: 150, spent: 50, revaluations: 20, adjustments: -5, grossAdjustments: 5};
    expect(articulationOf({...parts, netWorthChange: 115})).toMatchObject({kept: 100, explained: 115, holds: true});
    expect(articulationOf({...parts, netWorthChange: 125}).holds).toBe(false);
  });
});
