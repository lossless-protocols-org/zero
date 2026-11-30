/**
 * QA 2026-11-22, data and settings, logic layer: the Reports reads on the rich
 * record (richRecord.ts) and on the reports seed. The month card's sum (thesis
 * Result 4: net worth changed = Money in − Spent + Value change + Unexplained),
 * gross Unexplained, a custom range, the day's move count, category totals
 * (one below zero), Trends months against month summaries, with the month
 * starting on the 1st and on the 25th. Real LokiJS database and services.
 *
 * Bug ids (references/qa/bugs/data-settings.md) are in the names of it.failing cases.
 */
import {articulate, getAccountBalance, getGapTotals, getNetWorth} from '../../src/data/services/netWorthService';
import {getDayRangeSummary, getDaySummary, getMonthSummary} from '../../src/data/services/periodSummaryService';
import {getTrends} from '../../src/data/services/trendsService';
import {createRefund} from '../../src/data/services/refundService';
import {createExpense} from '../../src/data/services/expenseService';
import {createTransfer} from '../../src/data/services/transferService';
import {acceptCheckpoint} from '../../src/data/services/checkpointService';
import {getAllExpensesByMonth} from '../../src/data/services/expenseService';
import {getRefundRowsByMonth} from '../../src/data/services/refundService';
import {setMonthStartDay} from '../../src/data/services/userService';
import {daysOf, lastDayOf, periodFor, rangePeriod, type Period} from '../../src/domain/period';
import {shiftIsoDay} from '../../src/domain/dates';
import {trendMonths} from '../../src/domain/trends';
import {fromMoneyUnits, toMoneyUnits} from '../../src/domain/money';
import {spendingOf} from '../../src/domain/periodMath';
import type {IsoDay} from '../../src/domain/types';
import {seedRichRecord} from './richRecord';

jest.setTimeout(60_000);

const units = (n: number): number => toMoneyUnits(n);

/** The whole sum for a period, checked every way the screens read it. */
const checkPeriod = async (userId: string, from: string, to: string) => {
  const change = await articulate(userId, from, to);
  const flows = await getDayRangeSummary(userId, shiftIsoDay(from, -1), to);
  const gaps = await getGapTotals(userId, from, to);
  const startWorth = (await getNetWorth(userId, shiftIsoDay(from, -1))).total;
  const endWorth = (await getNetWorth(userId, to)).total;
  return {change, flows, gaps, startWorth, endWorth};
};

describe('REP the month card sum on the rich record', () => {
  const months = ['2026-08', '2026-09', '2026-10', '2026-11'];

  it.each([1, 25])(
    'REP-SUM1 month start day %i: every month articulates exactly and agrees with its parts',
    async startDay => {
      const seed = await seedRichRecord();
      await setMonthStartDay(seed.userId, startDay);
      for (const key of months) {
        const period = periodFor(key, startDay);
        const last = lastDayOf(period);
        const {change, flows, gaps, startWorth, endWorth} = await checkPeriod(seed.userId, period.start, last);
        const month = await getMonthSummary(seed.userId, period);
        // Money in and Spent are the month's.
        expect([key, change.received, change.spent]).toEqual([key, month.received, month.spent]);
        expect([key, flows.received, flows.spent]).toEqual([key, month.received, month.spent]);
        // Net worth changed = In − Out + Value change + Unexplained, and is the real change.
        expect(change.holds).toBe(true);
        expect(units(change.netWorthChange)).toBe(
          units(change.received) - units(change.spent) + units(change.revaluations) + units(change.adjustments),
        );
        expect([key, units(change.netWorthChange)]).toEqual([key, units(endWorth) - units(startWorth)]);
        // Home's line reads the same totals.
        expect([key, gaps]).toEqual([
          key,
          {
            revaluations: change.revaluations,
            adjustments: change.adjustments,
            grossAdjustments: change.grossAdjustments,
          },
        ]);
        expect(Math.abs(units(change.adjustments))).toBeLessThanOrEqual(units(change.grossAdjustments));
      }
    },
  );

  it('REP-SUM2 October (start day 1) carries the record’s value change and Unexplained', async () => {
    const seed = await seedRichRecord();
    await setMonthStartDay(seed.userId, 1);
    const change = await articulate(seed.userId, '2026-10-01', '2026-10-31');
    expect(change.revaluations).toBe(-4000);
    expect(change.adjustments).toBe(-123.45);
    expect(change.grossAdjustments).toBe(123.45);
  });

  it('REP-SUM3 gross Unexplained adds both directions while Unexplained nets them', async () => {
    const seed = await seedRichRecord();
    // November: the bank is counted 500 high on the 5th and 200 low on the 10th.
    const b5 = (await getAccountBalance(seed.userId, seed.bank, '2026-11-05')).balance;
    await acceptCheckpoint(seed.userId, {
      accountId: seed.bank,
      balance: b5 + 500,
      date: '2026-11-05' as IsoDay,
      note: '',
    });
    const b10 = (await getAccountBalance(seed.userId, seed.bank, '2026-11-10')).balance;
    await acceptCheckpoint(seed.userId, {
      accountId: seed.bank,
      balance: b10 - 200,
      date: '2026-11-10' as IsoDay,
      note: '',
    });
    const change = await articulate(seed.userId, '2026-11-01', '2026-11-30');
    expect(change.adjustments).toBe(300);
    expect(change.grossAdjustments).toBe(700);
    expect(change.holds).toBe(true);
  });
});

describe('REP custom range', () => {
  it('REP-RANGE1 1 Sep – 21 Nov: the range totals equal the day range and the articulation', async () => {
    const seed = await seedRichRecord();
    const from = '2026-09-01' as IsoDay;
    const to = '2026-11-21' as IsoDay;
    const period = rangePeriod(from, to);
    // What the range screen reads (useRangeReport): expenses and refunds of the period.
    const [expenses, refunds] = await Promise.all([
      getAllExpensesByMonth(seed.userId, period),
      getRefundRowsByMonth(seed.userId, period),
    ]);
    const screen = spendingOf(expenses, refunds);
    const {change, flows, startWorth, endWorth} = await checkPeriod(seed.userId, from, to);
    expect(screen.spent).toBe(flows.spent);
    expect(change.spent).toBe(flows.spent);
    expect(change.holds).toBe(true);
    expect(units(change.netWorthChange)).toBe(units(endWorth) - units(startWorth));
  });

  it('REP-RANGE2 a range of one day equals that day', async () => {
    const seed = await seedRichRecord();
    const day = '2026-10-04';
    expect(await getDayRangeSummary(seed.userId, '2026-10-03', day)).toEqual(await getDaySummary(seed.userId, day));
  });

  it('REP-RANGE3 the days of a month add up to the month (start day 25)', async () => {
    const seed = await seedRichRecord();
    const period: Period = periodFor('2026-09', 25);
    let spent = 0;
    let received = 0;
    for (const day of daysOf(period)) {
      const one = await getDaySummary(seed.userId, day);
      spent += units(one.spent);
      received += units(one.received);
    }
    const month = await getMonthSummary(seed.userId, period);
    expect([fromMoneyUnits(spent), fromMoneyUnits(received)]).toEqual([month.spent, month.received]);
  });
});

describe('REP day moves', () => {
  it('REP-MOVE1 a day counts its transfers and its lends and borrows, and moves change no total', async () => {
    const seed = await seedRichRecord();
    const day = async (d: string) => articulate(seed.userId, d, d);
    expect((await day('2026-09-15')).moveCount).toBe(1); // bank → fund by hand
    expect((await day('2026-10-07')).moveCount).toBe(1); // the SIP the rule made
    expect((await day('2026-10-10')).moveCount).toBe(1); // a lend through HDFC
    expect((await day('2026-10-12')).moveCount).toBe(1); // a borrow through no account (read through the default)
    expect((await day('2026-10-11')).moveCount).toBe(0);
    const tenth = await day('2026-10-10');
    expect([tenth.spent, tenth.received, tenth.netWorthChange]).toEqual([0, 0, 0]);
    // Two moves on one day, both counted, total added.
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.card,
      amount: 100,
      date: '2026-10-10' as IsoDay,
      note: '',
    });
    const both = await day('2026-10-10');
    expect([both.moveCount, both.moveTotal, both.netWorthChange]).toEqual([2, 2100, 0]);
  });
});

describe('REP category totals and Trends', () => {
  it.each([1, 25])(
    'REP-TR1 start day %i: each Trends month equals that month’s summary, and its categories add up',
    async startDay => {
      const seed = await seedRichRecord();
      await setMonthStartDay(seed.userId, startDay);
      const months = trendMonths('2026-11', 6, startDay);
      const points = await getTrends(seed.userId, months);
      expect(points.map(p => p.key)).toEqual(months.map(m => m.key));
      for (const point of points) {
        const month = await getMonthSummary(seed.userId, point.period);
        expect([point.key, point.spent, point.refunded, point.received, point.kept, point.count]).toEqual([
          point.key,
          month.spent,
          month.refunded,
          month.received,
          month.kept,
          month.count,
        ]);
        const categories = Object.values(point.byCategory).reduce((sum, v) => sum + units(v), 0);
        expect([point.key, categories]).toEqual([point.key, units(point.spent)]);
      }
    },
  );

  it('REP-TR2 a refund in a later month makes that month’s category negative, in Trends and in the month rows', async () => {
    const seed = await seedRichRecord();
    await setMonthStartDay(seed.userId, 1);
    // A 3,000 food bill on 30 Oct, 2,500 of it back on 2 Nov, and nothing else for food in November.
    const bill = await createExpense(seed.userId, 'Party', 3000, '', seed.food, '2026-10-30T20:00:00');
    await createRefund(bill, {amount: 2500, date: '2026-11-02T10:00:00', note: ''});
    const nov = periodFor('2026-11', 1);
    const [point] = await getTrends(seed.userId, [{key: '2026-11', period: nov}]);
    expect(point?.byCategory[seed.food]).toBe(-2500);
    const refunds = await getRefundRowsByMonth(seed.userId, nov);
    const food = refunds.filter(r => r.categoryId === seed.food).reduce((s, r) => s + units(r.amount), 0);
    expect(fromMoneyUnits(food)).toBe(2500);
    const month = await getMonthSummary(seed.userId, nov);
    expect(month.spent).toBe(point?.spent);
  });
});
