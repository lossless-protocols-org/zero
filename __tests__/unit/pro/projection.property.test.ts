/**
 * Law L5, as a property (audit 2026-11-29: "L5 is four examples"). The Free
 * view is a pure projection of the same rows: for many generated sets of
 * income categories and money-in rows, and both tiers, the tier-dependent
 * read points (the income-category projection and the month start) never
 * change the rows, never lose or double an amount, and going Free and back to Pro gives
 * the Pro view again. Every expected figure is the generator's own integer
 * sum; none comes from the code under test. A seeded PRNG (no dependency), so
 * a failure names its seed and replays.
 */
import {capsOf} from '../../../src/pro/features';
import {effectivePeriod} from '../../../src/pro/monthStart';
import {projectIncomeCategories} from '../../../src/pro/projection';

/* eslint-disable no-bitwise -- mulberry32 is defined in 32-bit integer operations */
/** mulberry32: small, seeded, the same sequence on every run. */
const prng = (seed: number) => {
  let a = seed >>> 0;
  return (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
/* eslint-enable no-bitwise */

interface Cat {
  id: string;
  sortOrder: number;
  categoryStatus: boolean;
}
interface Row {
  categoryId: string;
  /** In minor units: whole numbers, so sums are exact. */
  amount: number;
  /** 'YYYY-MM-DD' in 2026. */
  date: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const DAYS_IN_2026 = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const generate = (random: () => number) => {
  const int = (below: number) => Math.floor(random() * below);
  const count = 1 + int(6);
  // Sort orders are distinct, as the app writes them (CATEGORY_SORT_STEP apart).
  const orders = Array.from({length: count}, (_, i) => (i + 1) * 10).sort(() => random() - 0.5);
  const categories: Cat[] = orders.map((sortOrder, i) => ({id: `c${i}`, sortOrder, categoryStatus: random() < 0.7}));
  const rows: Row[] = Array.from({length: int(25)}, () => {
    const month = 1 + int(12);
    const day = 1 + int(DAYS_IN_2026[month - 1] ?? 28);
    return {categoryId: `c${int(count)}`, amount: 1 + int(1_000_000), date: `2026-${pad(month)}-${pad(day)}`};
  });
  return {categories, rows, storedDay: 1 + int(28)};
};

/** The month a day belongs to, worked by hand: on or after the start day, its own; before it, the one before. */
const monthOf = (date: string, startDay: number): string => {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  if (day >= startDay) {
    return `${year}-${pad(month)}`;
  }
  return month === 1 ? `${year - 1}-12` : `${year}-${pad(month - 1)}`;
};

const SEEDS = Array.from({length: 300}, (_, i) => 20261129 + i);
const PRO = capsOf(true);
const FREE = capsOf(false);

it.each(SEEDS)('seed %i: the Free view lists from the same rows, and changes none of them', seed => {
  const {categories, rows} = generate(prng(seed));
  const before = JSON.stringify({categories, rows});
  const active = categories.filter(c => c.categoryStatus);
  const lowest = active.reduce<Cat | null>(
    (best, c) => (best === null || c.sortOrder < best.sortOrder ? c : best),
    null,
  );

  const pro = projectIncomeCategories(categories, PRO);
  const free = projectIncomeCategories(categories, FREE);

  // Pro lists every active category; Free the one with the lowest sort order, or none.
  expect(pro.listed).toEqual(active);
  expect(free.listed).toEqual(lowest ? [lowest] : []);
  expect(free.oneCategory).toEqual(lowest);
  // Whatever Free lists, Pro lists too: a projection removes, it never invents.
  expect(free.listed.every(c => pro.listed.includes(c))).toBe(true);
  // Nothing was written; Free and back again is the Pro view it was.
  expect(JSON.stringify({categories, rows})).toBe(before);
  expect(projectIncomeCategories(categories, PRO)).toEqual(pro);
});

it.each(SEEDS)('seed %i: each tier cuts the year into months that hold every row exactly once', seed => {
  const {rows, storedDay} = generate(prng(seed));
  const months = Array.from({length: 14}, (_, i) => (i === 0 ? '2025-12' : i === 13 ? '2027-01' : `2026-${pad(i)}`));
  for (const [caps, startDay] of [
    [FREE, 1],
    [PRO, storedDay],
  ] as const) {
    // The generator's own sums: each row in the month the hand rule names.
    const expected = new Map<string, number>();
    for (const row of rows) {
      const key = monthOf(row.date, startDay);
      expected.set(key, (expected.get(key) ?? 0) + row.amount);
    }
    for (const month of months) {
      const period = effectivePeriod(month, storedDay, caps);
      // The period starts on the tier's day: the 1st for Free whatever is stored.
      expect(period.start).toBe(`${month}-${pad(startDay)}`);
      const inPeriod = rows.filter(r => r.date >= period.start && r.date < period.next);
      expect(inPeriod.reduce((sum, r) => sum + r.amount, 0)).toBe(expected.get(month) ?? 0);
    }
    // Months next to each other meet: no day falls between two, so none is counted twice or lost.
    for (let i = 1; i < months.length; i += 1) {
      expect(effectivePeriod(months[i - 1] ?? '', storedDay, caps).next).toBe(
        effectivePeriod(months[i] ?? '', storedDay, caps).start,
      );
    }
  }
});
