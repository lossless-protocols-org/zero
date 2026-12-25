/**
 * Owner ruling A6 (fix run F1; F80 A-053, A-090, B06, I-012, I-103): while a
 * delete waits on the undo strip, an account's figures drop at once with the
 * hidden row, and its refunds leave with it. The oracle is the database
 * itself: what the screen shows while the delete waits must be what it reads
 * once the delete is written, for a row no check holds and for one a check
 * holds (ruling A1). Real LokiJS database.
 */
import {createAccount} from '../../../src/data/services/accountService';
import {acceptCheckpoint} from '../../../src/data/services/checkpointService';
import {
  getAccountBalance,
  getAccountCounts,
  getAccountEntries,
  getAccountPeriod,
} from '../../../src/data/services/netWorthService';
import {createRefund} from '../../../src/data/services/refundService';
import {createTransfer, deleteTransfer} from '../../../src/data/services/transferService';
import type {IsoDay} from '../../../src/domain/types';
import {shownOf, type AccountView} from '../../../src/ui/hooks/usePersonDetail';
import {refundedShown, shownSpending, withoutPending} from '../../../src/ui/pendingView';
import {seedAccounts, type AccountsSeed} from '../../harness/accountsSeed';
import * as services from '../../harness/services';

const TODAY: IsoDay = '2026-11-20';
const AFTER = '2026-10-31';
/** A moment in 2026 by the device's clock, with milliseconds as Date.now() has them (see checkOrder). */
const at = (month: number, day: number, hour: number) => new Date(2026, month - 1, day, hour).getTime() + 250;

let seed: AccountsSeed;
beforeEach(async () => {
  jest.useFakeTimers({now: at(10, 1, 8), advanceTimers: true});
  seed = await seedAccounts(); // bank (HDFC) holds 5,000
});
afterEach(() => jest.useRealTimers());

/** The bank as its screen reads it (useAccountDetail's account read), with the rows before November. */
const read = async (accountId = seed.bank): Promise<AccountView> => {
  const [balance, counts, period, entries, older] = await Promise.all([
    getAccountBalance(seed.userId, accountId, TODAY),
    getAccountCounts(seed.userId, accountId),
    getAccountPeriod(seed.userId, accountId, AFTER, TODAY),
    getAccountEntries(seed.userId, accountId, AFTER, TODAY),
    getAccountEntries(seed.userId, accountId, null, AFTER),
  ]);
  return {
    name: 'HDFC',
    type: 'bank',
    side: 'held',
    priced: false,
    active: true,
    balance: balance.balance,
    lastCount: [...counts].reverse().find(count => count.date <= TODAY) ?? null,
    entriesSinceCount: false,
    period,
    after: AFTER,
    entries: shownOf(entries, counts),
    older: shownOf(older, counts),
  };
};

/** What the screen draws: figures, and each row with what it did. */
const drawn = (view: AccountView) => ({
  balance: view.balance,
  period: view.period,
  lastGap: view.lastCount?.gap ?? null,
  rows: view.entries.map(row => [row.entry.id, row.effect]),
  older: (view.older ?? []).map(row => [row.entry.id, row.effect]),
});

const spend = (title: string, amount: number, date: string) =>
  services.createExpense(seed.userId, title, amount, '', seed.snacks, date, {accountId: seed.bank});

/** The figures while `id` waits on the strip equal the figures read after `remove` writes it. */
const expectPendingToMatchWritten = async (id: string, remove: () => Promise<void>, accountId = seed.bank) => {
  const pending = drawn(withoutPending(await read(accountId), new Set([id])));
  await remove();
  expect(pending).toEqual(drawn(await read(accountId)));
};

it('takes a row no check holds off the balance, the period and its day', async () => {
  jest.setSystemTime(at(11, 12, 9));
  const lunch = await spend('Lunch', 300, '2026-11-12T09:00:00');
  await spend('Taxi', 80, '2026-11-12T10:00:00');
  const before = await read();
  expect(withoutPending(before, new Set([lunch])).balance).toBe(before.balance + 300);
  await expectPendingToMatchWritten(lunch, () => services.deleteExpenseById(lunch));
});

it('leaves the balance where a later check set it and moves that check’s gap instead (A1)', async () => {
  jest.setSystemTime(at(11, 12, 9));
  const lunch = await spend('Lunch', 300, '2026-11-12T09:00:00');
  jest.setSystemTime(at(11, 12, 10));
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4600, date: '2026-11-12', note: ''});
  jest.setSystemTime(at(11, 12, 11));
  await spend('Taxi', 80, '2026-11-12T11:00:00');
  const before = await read();
  expect(withoutPending(before, new Set([lunch])).balance).toBe(before.balance);
  await expectPendingToMatchWritten(lunch, () => services.deleteExpenseById(lunch));
});

it('hides an expense’s refunds with it', async () => {
  jest.setSystemTime(at(11, 12, 9));
  const lunch = await spend('Lunch', 300, '2026-11-12T09:00:00');
  jest.setSystemTime(at(11, 14, 9));
  const back = await createRefund(lunch, {amount: 50, date: '2026-11-14T09:00:00', note: ''});
  const pending = withoutPending(await read(), new Set([lunch]));
  expect(pending.entries.map(row => row.entry.id)).not.toContain(back);
  await expectPendingToMatchWritten(lunch, () => services.deleteExpenseById(lunch));
});

it('moves the start of the month for a row before it, and a November check’s gap when one holds it', async () => {
  jest.setSystemTime(at(10, 20, 9));
  const old = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.cash,
    amount: 700,
    date: '2026-10-20',
    note: '',
  });
  jest.setSystemTime(at(11, 5, 9));
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4500, date: '2026-11-05', note: ''});
  await expectPendingToMatchWritten(old, () => deleteTransfer(old));
});

it('moves the gap of the check nearest above the row, not the newest check, when two checks stand', async () => {
  jest.setSystemTime(at(10, 30, 9));
  const old = await spend('Snack', 50, '2026-10-30T09:00:00');
  jest.setSystemTime(at(11, 1, 9));
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4950, date: '2026-11-01', note: ''});
  jest.setSystemTime(at(11, 10, 9));
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4950, date: '2026-11-10', note: ''});
  await expectPendingToMatchWritten(old, () => services.deleteExpenseById(old));
});

it('takes a row made after the opening, on the opening day, off the balance, not the listed opening count', async () => {
  jest.setSystemTime(at(11, 20, 9));
  const wallet = await createAccount(seed.userId, {
    name: 'Wallet',
    type: 'bank',
    openingBalance: 1000,
    openingDate: TODAY,
    icon: 'wallet',
    color: '#224466',
  });
  jest.setSystemTime(at(11, 20, 10));
  // A check dated before the opening gives the opening count a gap, so the list shows it.
  await acceptCheckpoint(seed.userId, {accountId: wallet, balance: 900, date: '2026-11-19', note: ''});
  jest.setSystemTime(at(11, 20, 11));
  const tea = await services.createExpense(seed.userId, 'Tea', 100, '', seed.snacks, `${TODAY}T11:00:00`, {
    accountId: wallet,
  });
  await expectPendingToMatchWritten(tea, () => services.deleteExpenseById(tea), wallet);
});

it('gives the same view back while nothing on it is pending', async () => {
  const view = await read();
  expect(withoutPending(view, new Set(['elsewhere']))).toBe(view);
});

// I-400 (R6, ruling A6): the day and category figures counted a delete waiting out its undo window.
describe('shownSpending', () => {
  const expenses = [{id: 'e1'}, {id: 'e2'}];
  const refunds = [
    {id: 'r1', expenseId: 'e1'},
    {id: 'r2', expenseId: 'e9'},
  ];

  it('gives back the same rows while nothing waits, so a screen can memo on them', () => {
    const shown = shownSpending(expenses, refunds, new Set());
    expect(shown.expenses).toBe(expenses);
    expect(shown.refunds).toBe(refunds);
  });

  it('leaves out a waiting refund', () => {
    expect(shownSpending(expenses, refunds, new Set(['r2'])).refunds).toEqual([{id: 'r1', expenseId: 'e1'}]);
  });

  it('leaves out a waiting expense and the refunds of it', () => {
    const shown = shownSpending(expenses, refunds, new Set(['e1']));
    expect(shown.expenses).toEqual([{id: 'e2'}]);
    expect(shown.refunds).toEqual([{id: 'r2', expenseId: 'e9'}]);
  });
});

describe('refundedShown (HOME-026, ruling A6)', () => {
  const refunds = [
    {id: 'r1', expenseId: 'e1', amount: 50},
    {id: 'r2', expenseId: 'e1', amount: 20.1},
    {id: 'r3', expenseId: 'e2', amount: 5},
  ];
  it('takes a refund waiting on the strip off its own expense only, exactly', () => {
    expect(refundedShown('e1', 70.1, refunds, new Set(['r1']))).toBe(20.1);
    expect(refundedShown('e1', 70.1, refunds, new Set(['r2']))).toBe(50);
    expect(refundedShown('e2', 5, refunds, new Set(['r1']))).toBe(5);
  });
  it('leaves it as it is with nothing waiting', () => {
    expect(refundedShown('e1', 70.1, refunds, new Set())).toBe(70.1);
  });
});
