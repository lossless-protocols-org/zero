/**
 * QA (logic layer): net worth, articulate and every figure the Money, Debts,
 * account and Net worth screens read, on rich random histories (thesis
 * section 4, Results 2 and 4, F1, F7, S5, S6). Real LokiJS database, real
 * services; the harness oracle replays the rows apart from src/domain.
 */
import {createTransfer} from '../../src/data/services/transferService';
import {createDebt} from '../../src/data/services/debtService';
import {acceptCheckpoint} from '../../src/data/services/checkpointService';
import {
  articulate,
  getAccountCounts,
  getAccountEntries,
  getAccountPeriod,
  getGapTotals,
  getNetWorth,
  getPersonEntries,
  getPersonPeriod,
} from '../../src/data/services/netWorthService';
import {toMoneyUnits} from '../../src/domain/money';
import {getDayRangeSummary} from '../../src/data/services/periodSummaryService';
import type {IsoDay} from '../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import {FIRST_DAY, LAST_DAY, randomHistory, thesisBreaks} from './accountsQaKit';

const SEEDS = [11, 23, 37, 41, 59, 73];
const MID = '2026-09-30' as IsoDay; // a fixed calendar day inside the histories

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0, bank 5,000, card owing 1,500, fund 9,000
});

describe('NW-RAND: random histories, every figure against the thesis', () => {
  it.each(SEEDS)('history %i: October (a period after counts and moves)', async n => {
    await randomHistory(seed, n);
    expect(await thesisBreaks(seed.userId, MID, LAST_DAY)).toEqual([]);
  });

  it.each(SEEDS)('history %i: the whole span from before the first entry', async n => {
    await randomHistory(seed, n);
    expect(await thesisBreaks(seed.userId, '2026-08-31' as IsoDay, LAST_DAY)).toEqual([]);
  });

  it.each(SEEDS)('history %i: a single day in the middle', async n => {
    await randomHistory(seed, n);
    expect(await thesisBreaks(seed.userId, '2026-09-14' as IsoDay, '2026-09-15' as IsoDay)).toEqual([]);
  });
});

describe('NW-MOVE: a move never changes net worth, Spent or Money in (F1, F3)', () => {
  // A move before a later count changes that count's gap (F3), so net worth may move by exactly the
  // change in Value change + Unexplained, and by nothing else.
  it.each(SEEDS)('history %i: adding one move of each kind changes only the gaps of later counts', async n => {
    const history = await randomHistory(seed, n, 30);
    const read = async () => {
      const [worth, summary, gaps] = await Promise.all([
        getNetWorth(seed.userId, LAST_DAY),
        getDayRangeSummary(seed.userId, '2026-08-31', LAST_DAY),
        getGapTotals(seed.userId, FIRST_DAY, LAST_DAY),
      ]);
      // Net worth less the gaps of the span: what the entries alone made of it.
      const less = Math.round((worth.total - gaps.revaluations - gaps.adjustments) * 100) / 100;
      return {netLessGaps: less, spent: summary.spent, received: summary.received};
    };
    const before = await read();
    const [riya] = history.people;
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.card,
      amount: 1234.56,
      date: '2026-10-20' as IsoDay,
      note: '',
    });
    await createDebt(seed.userId, 321, '', riya ?? '', '2026-10-21T10:00:00', 'Lend', {accountId: seed.bank});
    await createDebt(seed.userId, 99, '', riya ?? '', '2026-10-22T10:00:00', 'Borrow', {accountId: seed.cash});
    await createDebt(seed.userId, 50, '', riya ?? '', '2026-10-23T10:00:00', 'Lend');
    expect(await read()).toEqual(before);
  });
});

describe('NW-ART: articulate on known numbers', () => {
  it('NW-ART-1 a month with In, Out, a count gap, a value change and moves', async () => {
    const day = (d: number) => `2026-10-${String(d).padStart(2, '0')}` as IsoDay;
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.card,
      amount: 500,
      date: day(3),
      note: '',
    });
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4400, date: day(5), note: ''}); // gap −100
    await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9300, date: day(6), note: ''}); // value +300
    const art = await articulate(seed.userId, day(1), day(31));
    expect(art).toMatchObject({
      netWorthChange: 200,
      received: 0,
      spent: 0,
      revaluations: 300,
      adjustments: -100,
      grossAdjustments: 100,
      moveCount: 1,
      moveTotal: 500,
      holds: true,
    });
  });

  it('NW-ART-2 gross Unexplained adds both directions (S6, F6)', async () => {
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5100, date: '2026-10-05' as IsoDay, note: ''});
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: '2026-10-06' as IsoDay, note: ''});
    const gaps = await getGapTotals(seed.userId, '2026-10-01', '2026-10-31');
    expect(gaps).toEqual({revaluations: 0, adjustments: 0, grossAdjustments: 200});
    const art = await articulate(seed.userId, '2026-10-01', '2026-10-31');
    expect(art.grossAdjustments).toBe(200);
  });

  it('NW-ART-3 since the start: Opening is in the account period and in no change', async () => {
    const period = await getAccountPeriod(seed.userId, seed.bank, null, LAST_DAY);
    expect(period).toMatchObject({start: 0, end: 5000, opening: 5000, received: 0, spent: 0, moves: 0});
    const art = await articulate(seed.userId, FIRST_DAY, LAST_DAY);
    expect(art.netWorthChange).toBe(0);
  });
});

describe('NW-LIST: the account screen list adds up to its period block (rows = figure)', () => {
  it.each(SEEDS)('history %i: every account, October: rows and count gaps = end − start', async n => {
    await randomHistory(seed, n);
    const worth = await getNetWorth(seed.userId, LAST_DAY);
    const broke: string[] = [];
    for (const account of worth.accounts) {
      const [period, entries, counts] = await Promise.all([
        getAccountPeriod(seed.userId, account.accountId, MID, LAST_DAY),
        getAccountEntries(seed.userId, account.accountId, MID, LAST_DAY),
        getAccountCounts(seed.userId, account.accountId),
      ]);
      const gapOf = new Map(counts.map(c => [c.id, c.gap]));
      const units = entries.reduce(
        (s, e) => s + toMoneyUnits(e.kind === 'checkpoint' ? (gapOf.get(e.id) ?? 0) : e.amount),
        0,
      );
      if (units !== toMoneyUnits(period.end - period.start)) {
        broke.push(`${account.name}: rows ${units / 10_000} vs change ${period.end - period.start}`);
      }
    }
    expect(broke).toEqual([]);
  });

  it.each(SEEDS)('history %i: since the start, every account: end = Opening + In − Out + moves + gaps', async n => {
    await randomHistory(seed, n);
    const worth = await getNetWorth(seed.userId, LAST_DAY);
    const broke: string[] = [];
    for (const account of worth.accounts) {
      const p = await getAccountPeriod(seed.userId, account.accountId, null, LAST_DAY);
      const parts = [p.opening, p.received, -p.spent, p.moves, p.revaluations, p.adjustments];
      const sum = parts.reduce((s, x) => s + toMoneyUnits(x), 0);
      if (sum !== toMoneyUnits(p.end) || toMoneyUnits(p.end) !== toMoneyUnits(account.balance)) {
        broke.push(`${account.name}: parts ${sum / 10_000}, end ${p.end}, balance ${account.balance}`);
      }
    }
    expect(broke).toEqual([]);
  });

  it.each(SEEDS)("history %i: a person's rows add up to their period moves", async n => {
    const history = await randomHistory(seed, n);
    for (const person of history.people) {
      const [period, entries] = await Promise.all([
        getPersonPeriod(seed.userId, person, MID, LAST_DAY),
        getPersonEntries(seed.userId, person, MID, LAST_DAY),
      ]);
      const units = entries.reduce((s, e) => s + toMoneyUnits(e.amount), 0);
      expect(units).toBe(toMoneyUnits(period.moves));
      expect(toMoneyUnits(period.end - period.start)).toBe(toMoneyUnits(period.moves));
    }
  });
});
