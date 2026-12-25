/**
 * QA kit for the accounts / debts / net worth suites (references/qa/QA_BRIEF.md, logic
 * layer). Not a test file: the three *.qa.test.* suites import it.
 *
 * - `randomHistory`: a rich, seeded random history written through the real
 *   services (expenses, refunds, money in, transfers, lends and borrows with
 *   and without an account, counts incl. two on one day, accounts with and
 *   without a starting count and an As of day, a closed account).
 * - `thesisBreaks`: every figure the screens read, checked against the
 *   thesis (section 4, Results 2 and 4, F7) and against the harness oracle
 *   (positionsOracle.ts), which replays the rows apart from src/domain.
 */
import {createAccount, setAccountArchived} from '../../src/data/services/accountService';
import {createTransfer} from '../../src/data/services/transferService';
import {createIncome} from '../../src/data/services/incomeService';
import {createRefund} from '../../src/data/services/refundService';
import {createDebt} from '../../src/data/services/debtService';
import {acceptCheckpoint} from '../../src/data/services/checkpointService';
import {articulate, getAccountPeriod, getNetWorth, getPersonBalances} from '../../src/data/services/netWorthService';
import {getDayRangeSummary} from '../../src/data/services/periodSummaryService';
import {defaultIncomeCategoryId} from '../../src/data/database/defaultIncomeCategory';
import {isPricedType, sideOfType} from '../../src/domain/accounts';
import {partsOf} from '../../src/domain/positions';
import {shiftIsoDay} from '../../src/domain/dates';
import {toMoneyUnits} from '../../src/domain/money';
import type {IsoDay} from '../../src/domain/types';
import {oracleBalance, oracleNetWorth, readOracle} from '../harness/positionsOracle';
import * as services from '../harness/services';
import type {AccountsSeed} from '../harness/accountsSeed';

/** Days of the random histories: Sept and Oct 2026, all before any test's "today". */
export const FIRST_DAY = '2026-09-01' as IsoDay; // a fixed calendar day
export const LAST_DAY = '2026-10-31' as IsoDay; // a fixed calendar day

/** A small seeded generator (mulberry32), so a failing history can be replayed by its seed. */
/* eslint-disable no-bitwise -- mulberry32 is defined in 32-bit integer operations */
const prng = (seed: number) => {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number): number => lo + Math.floor(next() * (hi - lo + 1));
  const pick = <T>(list: readonly T[]): T => {
    const found = list[int(0, list.length - 1)];
    if (found === undefined) {
      throw new Error('pick from an empty list');
    }
    return found;
  };
  return {next, int, pick};
};
/* eslint-enable no-bitwise */

export interface History {
  /** Every account made, default first. */
  accounts: string[];
  people: string[];
  incomeCategory: string;
}

const dayIn = (rand: ReturnType<typeof prng>): IsoDay => shiftIsoDay(FIRST_DAY, rand.int(0, 60));

/** Money with paise, as typed. */
const amountOf = (rand: ReturnType<typeof prng>, max: number): number => rand.int(1, max * 100) / 100;

/**
 * Writes one random history on top of `seed` (cash, bank, card, fund).
 * Adds a priced fund with a dated starting count, a wallet with a dated
 * starting count, a loan, two people, then `steps` random statements.
 */
export const randomHistory = async (seed: AccountsSeed, seedNumber: number, steps = 60): Promise<History> => {
  const rand = prng(seedNumber);
  const userId = seed.userId;
  const gold = await createAccount(userId, {
    name: 'Gold',
    type: 'investment',
    openingBalance: 20_000,
    openingDate: shiftIsoDay(FIRST_DAY, rand.int(0, 30)),
    icon: 'coins',
    color: '',
    kind: 'Gold',
  });
  const wallet = await createAccount(userId, {
    name: 'Wallet',
    type: 'wallet',
    openingBalance: 700,
    openingDate: shiftIsoDay(FIRST_DAY, rand.int(0, 30)),
    icon: 'wallet',
    color: '',
  });
  const loan = await createAccount(userId, {
    name: 'Bike loan',
    type: 'loan',
    openingBalance: -40_000,
    openingDate: null,
    icon: 'hand-coins',
    color: '',
  });
  const people = [
    await services.createDebtor('Riya', userId, 'user', 'Friends', '#222222'),
    await services.createDebtor('Maa', userId, 'user', 'Family', '#333333'),
  ];
  const accounts = [seed.cash, seed.bank, seed.card, seed.fund, gold, wallet, loan];
  const payable = [seed.cash, seed.bank, seed.card, wallet];
  const incomeCategory = defaultIncomeCategoryId(userId);
  const expenses: Array<{id: string; amount: number; day: IsoDay}> = [];
  for (let step = 0; step < steps; step += 1) {
    const day = dayIn(rand);
    const roll = rand.next();
    if (roll < 0.3) {
      const amount = amountOf(rand, 3000);
      const id = await services.createExpense(userId, `Thing ${step}`, amount, '', seed.snacks, `${day}T10:00:00`, {
        accountId: rand.pick(payable),
      });
      expenses.push({id, amount, day});
    } else if (roll < 0.45) {
      await createIncome(userId, {
        categoryId: incomeCategory,
        amount: amountOf(rand, 20_000),
        date: day,
        note: `In ${step}`,
        accountId: rand.pick([seed.cash, seed.bank, wallet]),
      });
    } else if (roll < 0.5 && expenses.length > 0) {
      const parent = rand.pick(expenses);
      const refundDay = parent.day > day ? parent.day : day;
      try {
        await createRefund(parent.id, {
          amount: Math.min(parent.amount, amountOf(rand, 300)),
          date: refundDay,
          note: '',
        });
      } catch {
        // A second refund past what is left is refused by design; the history goes on.
      }
    } else if (roll < 0.65) {
      const from = rand.pick(accounts);
      const to = rand.pick(accounts.filter(a => a !== from));
      await createTransfer(userId, {
        fromAccountId: from,
        toAccountId: to,
        amount: amountOf(rand, 5000),
        date: day,
        note: '',
      });
    } else if (roll < 0.78) {
      const withAccount = rand.next() < 0.6;
      await createDebt(
        userId,
        amountOf(rand, 4000),
        '',
        rand.pick(people),
        `${day}T11:00:00`,
        rand.next() < 0.5 ? 'Borrow' : 'Lend',
        withAccount ? {accountId: rand.pick(payable)} : {},
      );
    } else {
      const account = rand.pick(accounts);
      const counted = rand.int(-500_000, 5_000_000) / 100;
      await acceptCheckpoint(userId, {accountId: account, balance: counted, date: day, note: ''});
      if (rand.next() < 0.25) {
        // A second count on the same day: the one made last stands. A few ms apart, so the two are
        // ordered by when they were made (two in one ms are bug ACC-3 in references/qa/bugs/accounts-debts.md).
        await new Promise(resolve => setTimeout(resolve, 3));
        await acceptCheckpoint(userId, {accountId: account, balance: counted + 10, date: day, note: ''});
      }
    }
  }
  // A closed account still counts (it keeps its money).
  await setAccountArchived(wallet, true);
  return {accounts, people, incomeCategory};
};

/**
 * Every thesis identity a screen relies on, for the period (after, to]:
 * returns the list of what broke (empty when all hold).
 */
export const thesisBreaks = async (userId: string, after: IsoDay, to: IsoDay): Promise<string[]> => {
  const broke: string[] = [];
  const say = (what: string, expected: number, actual: number) => {
    if (toMoneyUnits(expected) !== toMoneyUnits(actual)) {
      broke.push(`${what}: expected ${expected}, got ${actual}`);
    }
  };
  const oracle = await readOracle();
  const [worthStart, worthEnd, people] = await Promise.all([
    getNetWorth(userId, after),
    getNetWorth(userId, to),
    getPersonBalances(userId, to),
  ]);
  // Every balance equals the replay (Rule 3), and net worth is their sum (section 4).
  for (const account of worthEnd.accounts) {
    const raw = oracle.accounts.find(a => a['id'] === account.accountId);
    if (raw) {
      say(`balance of ${account.name} on ${to}`, oracleBalance(oracle, raw, to) / 10_000, account.balance);
    }
  }
  say(`net worth on ${to}`, oracleNetWorth(oracle, to) / 10_000, worthEnd.total);
  say(`net worth on ${after}`, oracleNetWorth(oracle, after) / 10_000, worthStart.total);
  // Held − Owed = net worth, with people on the owed side (section 4).
  const units = (n: number) => toMoneyUnits(n);
  const heldUnits = worthEnd.accounts.filter(a => sideOfType(a.type) === 'held').map(a => units(a.balance));
  const owedUnits = [
    ...worthEnd.accounts.filter(a => sideOfType(a.type) === 'owed').map(a => units(a.balance)),
    ...people.map(p => units(p.balance)),
  ];
  const held = heldUnits.reduce((s, u) => s + u, 0);
  const owedSum = owedUnits.reduce((s, u) => s + u, 0);
  say('held + owed balances = net worth', worthEnd.total, (held + owedSum) / 10_000);
  // The two parts add up to the sum (section 4, S5).
  const heldParts = partsOf(heldUnits);
  say('held parts add up', held / 10_000, (heldParts.above + heldParts.below) / 10_000);
  // Result 4: change = In − Out + Value change + Unexplained, and holds.
  const from = shiftIsoDay(after, 1);
  const art = await articulate(userId, from, to);
  say('articulate.netWorthChange = end − start', worthEnd.total - worthStart.total, art.netWorthChange);
  say(
    'change = In − Out + Value change + Unexplained',
    art.netWorthChange,
    art.received - art.spent + art.revaluations + art.adjustments,
  );
  if (!art.holds) {
    broke.push('articulate.holds is false');
  }
  const summary = await getDayRangeSummary(userId, after, to);
  say('articulate In = summary In', summary.received, art.received);
  say('articulate Out = summary Out', summary.spent, art.spent);
  if (art.grossAdjustments < Math.abs(art.adjustments)) {
    broke.push(`gross Unexplained ${art.grossAdjustments} below |Unexplained| ${art.adjustments}`);
  }
  // F7 per account: end − start = In − Out + moves + Value change + Unexplained; and the period totals add up.
  let sumIn = 0;
  let sumOut = 0;
  let sumMoves = 0;
  let sumReval = 0;
  let sumAdj = 0;
  for (const account of worthEnd.accounts) {
    const p = await getAccountPeriod(userId, account.accountId, after, to);
    const start = worthStart.accounts.find(a => a.accountId === account.accountId)?.balance ?? 0;
    say(`${account.name} period start = balance on ${after}`, start, p.start);
    say(`${account.name} period end = balance on ${to}`, account.balance, p.end);
    say(`${account.name} F7`, p.end - p.start, p.received - p.spent + p.moves + p.revaluations + p.adjustments);
    if (!isPricedType(account.type) && p.revaluations !== 0) {
      broke.push(`${account.name} is not priced and shows a value change ${p.revaluations}`);
    }
    if (isPricedType(account.type) && p.adjustments !== 0) {
      broke.push(`${account.name} is priced and shows Unexplained ${p.adjustments}`);
    }
    sumIn += units(p.received);
    sumOut += units(p.spent);
    sumMoves += units(p.moves);
    sumReval += units(p.revaluations);
    sumAdj += units(p.adjustments);
  }
  say('accounts In add up to In', art.received, sumIn / 10_000);
  say('accounts Out add up to Out', art.spent, sumOut / 10_000);
  say('accounts Value change add up', art.revaluations, sumReval / 10_000);
  say('accounts Unexplained add up', art.adjustments, sumAdj / 10_000);
  // Moves of all the accounts and the people together are zero (section 4).
  const peopleStart = await getPersonBalances(userId, after);
  const peopleMoves = people.reduce(
    (s, p) => s + units(p.balance) - units(peopleStart.find(q => q.debtorId === p.debtorId)?.balance ?? 0),
    0,
  );
  say('moves of every account and person add to zero', 0, (sumMoves + peopleMoves) / 10_000);
  return broke;
};
