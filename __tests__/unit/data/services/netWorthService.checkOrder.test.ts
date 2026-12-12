/**
 * Ruling A1 (fix run F1; F113 A-050/I-068): a move out of an account checked
 * today, made after the check, lowers that account; before A1 the check took
 * it in, so the source kept its money, the destination rose, and Held and
 * Net worth went up by money that never existed. A row back-dated onto a
 * checked day, and every row of a check made on a later day, stay inside it.
 * F112 (A-049, I-064): the account's day lists its rows in that same order.
 */
import {acceptCheckpoint} from '../../../../src/data/services/checkpointService';
import {createTransfer} from '../../../../src/data/services/transferService';
import {
  getAccountBalance,
  getAccountCounts,
  getAccountEntries,
  getNetWorth,
} from '../../../../src/data/services/netWorthService';
import type {IsoDay} from '../../../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';
import * as services from '../../../harness/services';
import {createAccount} from '../../../../src/data/services/accountService';

const D: IsoDay = '2026-11-10';
/**
 * A moment in November 2026 by the device's clock, with milliseconds as Date.now() has them. A legacy
 * stamp (the date read as UTC) is a whole second, so at UTC (London in winter) a row made on the exact
 * second its date string names would be a legacy stamp by definition, and A1 keeps it inside every check.
 */
const at = (day: number, hour: number) => new Date(2026, 10, day, hour).getTime() + 250;

let seed: AccountsSeed;
beforeEach(async () => {
  jest.useFakeTimers({now: at(9, 8), advanceTimers: true});
  seed = await seedAccounts(); // cash 0 (default), bank 5,000, card owing 1,500, fund 9,000
});
afterEach(() => jest.useRealTimers());

const move = (amount: number, date = D) =>
  createTransfer(seed.userId, {fromAccountId: seed.bank, toAccountId: seed.cash, amount, date, note: ''});
const balance = async (accountId: string, day = D) => (await getAccountBalance(seed.userId, accountId, day)).balance;

describe('a check made on its own day is the balance when it was made', () => {
  it('a move made after the check on its day leaves the source and never changes net worth', async () => {
    jest.setSystemTime(at(10, 9));
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: D, note: ''});
    const worthBefore = (await getNetWorth(seed.userId, D)).total;
    jest.setSystemTime(at(10, 10));
    await move(1000);
    expect(await balance(seed.bank)).toBe(4000);
    expect(await balance(seed.cash)).toBe(1000);
    expect((await getNetWorth(seed.userId, D)).total).toBe(worthBefore);
    expect((await getNetWorth(seed.userId, '2026-11-30')).total).toBe(worthBefore);
    // The check's gap is what it found when made: nothing.
    expect((await getAccountCounts(seed.userId, seed.bank)).map(c => c.gap)).toEqual([0]);
  });

  it('a move made before the check on its day is inside it', async () => {
    jest.setSystemTime(at(10, 8));
    await move(1000);
    jest.setSystemTime(at(10, 9));
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4000, date: D, note: ''});
    expect(await balance(seed.bank)).toBe(4000);
    expect((await getAccountCounts(seed.userId, seed.bank)).map(c => c.gap)).toEqual([0]);
  });

  it('a move back-dated onto the checked day (made the next day) is inside the check', async () => {
    jest.setSystemTime(at(10, 9));
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: D, note: ''});
    jest.setSystemTime(at(11, 9));
    await move(1000);
    expect(await balance(seed.bank)).toBe(5000);
    expect(await balance(seed.cash)).toBe(1000);
  });

  it('a back-dated check is the balance at the end of its day, whatever was made after it', async () => {
    jest.setSystemTime(at(12, 9));
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: D, note: ''});
    jest.setSystemTime(at(12, 10));
    await move(1000);
    expect(await balance(seed.bank)).toBe(5000);
  });
});

describe("an account's day, newest first in the order the rows were made", () => {
  it("lists a day's check above the rows it holds and below the rows made after it", async () => {
    jest.setSystemTime(at(10, 7));
    await move(10);
    jest.setSystemTime(at(10, 8));
    await move(20);
    jest.setSystemTime(at(10, 9));
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4970, date: D, note: ''});
    jest.setSystemTime(at(10, 10));
    await move(30);
    jest.setSystemTime(at(11, 8));
    await move(40, '2026-11-11');
    const rows = await getAccountEntries(seed.userId, seed.bank, '2026-11-09', '2026-11-11');
    expect(rows.map(r => `${r.date.slice(0, 10)} ${r.kind} ${r.amount}`)).toEqual([
      '2026-11-11 transferOut -40',
      '2026-11-10 transferOut -30',
      '2026-11-10 checkpoint 4970',
      '2026-11-10 transferOut -20',
      '2026-11-10 transferOut -10',
    ]);
  });

  it('a check made on a later day heads its day: it holds every row of it', async () => {
    jest.setSystemTime(at(10, 10));
    await move(30);
    jest.setSystemTime(at(12, 9));
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4970, date: D, note: ''});
    const rows = await getAccountEntries(seed.userId, seed.bank, '2026-11-09', D);
    expect(rows.map(r => r.kind)).toEqual(['checkpoint', 'transferOut']);
  });
});

// A1 for the opening count (coordinator, fix run F1): "Balance today" is a check made when the account
// was, so a spend or a move entered later that day counts after it. A back-dated opening keeps every
// row of its day inside it.
describe('the opening count is a check made when the account was', () => {
  const open = (openingDate: IsoDay) =>
    createAccount(seed.userId, {
      name: 'Wallet',
      type: 'bank',
      openingBalance: 1000,
      openingDate,
      icon: 'wallet',
      color: '#224466',
    });

  it('an account opened today at ₹1,000, then a ₹100 spend and a ₹100 move later today, reads ₹800', async () => {
    jest.setSystemTime(at(10, 9));
    const wallet = await open(D);
    jest.setSystemTime(at(10, 10));
    await services.createExpense(seed.userId, 'Tea', 100, '', seed.snacks, `${D}T10:00:00`, {accountId: wallet});
    expect(await balance(wallet)).toBe(900);
    jest.setSystemTime(at(10, 11));
    await createTransfer(seed.userId, {fromAccountId: wallet, toAccountId: seed.cash, amount: 100, date: D, note: ''});
    expect(await balance(wallet)).toBe(800);
    expect(await balance(wallet, '2026-11-30')).toBe(800);
  });

  it('an opening back-dated to D (made the next day) holds every row of D', async () => {
    jest.setSystemTime(at(11, 9));
    const wallet = await open(D);
    jest.setSystemTime(at(11, 10));
    await services.createExpense(seed.userId, 'Tea', 100, '', seed.snacks, `${D}T10:00:00`, {accountId: wallet});
    expect(await balance(wallet)).toBe(1000);
  });

  it('lists a row made later on the opening day above the listed opening count, the order it counts in', async () => {
    jest.setSystemTime(at(10, 9));
    const wallet = await open(D);
    jest.setSystemTime(at(10, 10));
    // A check dated before the opening gives the opening count a gap, so the list shows it.
    await acceptCheckpoint(seed.userId, {accountId: wallet, balance: 900, date: '2026-11-09', note: ''});
    jest.setSystemTime(at(10, 11));
    await services.createExpense(seed.userId, 'Tea', 100, '', seed.snacks, `${D}T11:00:00`, {accountId: wallet});
    const rows = await getAccountEntries(seed.userId, wallet, null, D);
    expect(rows.map(r => `${r.date.slice(0, 10)} ${r.kind} ${r.amount}`)).toEqual([
      '2026-11-10 expense -100',
      '2026-11-10 checkpoint 1000',
      '2026-11-09 checkpoint 900',
    ]);
  });
});
