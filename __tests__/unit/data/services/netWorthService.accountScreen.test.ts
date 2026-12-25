/**
 * The reads and the one write behind the Money tab, the account screen and
 * the Move form (build brief 2026-11-22): an account's standing counts with
 * the gap each finds now; whether entries follow a count (thesis S7); a
 * person read as an account (balance, period, rows, each through the account
 * it named, else the default); an entry's category and note; and deleting an
 * account only when nothing names it (thesis P7). Real LokiJS database.
 */
import {
  AccountRuleError,
  createAccount,
  deleteAccount,
  getAccountById,
  isAccountNamed,
} from '../../../../src/data/services/accountService';
import {acceptCheckpoint} from '../../../../src/data/services/checkpointService';
import {createTransfer} from '../../../../src/data/services/transferService';
import {createDebt} from '../../../../src/data/services/debtService';
import {
  getAccountBalance,
  getAccountCounts,
  getAccountEntries,
  getPersonBalances,
  getPersonEntries,
  getPersonPeriod,
  hasEntriesBetween,
} from '../../../../src/data/services/netWorthService';
import type {IsoDay} from '../../../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';
import * as services from '../../../harness/services';

const day = (d: number): IsoDay => `2026-11-${String(d).padStart(2, '0')}` as IsoDay; // two digits, a real November day

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts(); // Cash 0 (default), HDFC 5,000, Amex −1,500, Index fund 9,000
});

it('each standing count with the gap it finds as the rows stand now', async () => {
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4900, date: day(3), note: ''});
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4800, date: day(10), note: ''});
  expect(await getAccountCounts(seed.userId, seed.bank)).toEqual([
    expect.objectContaining({date: day(3), balance: 4900, gap: -100, kind: 'adjustment'}),
    expect.objectContaining({date: day(10), balance: 4800, gap: -100}),
  ]);
  // An entry stated later, before the first count, moves that count's gap (thesis F3).
  await services.createExpense(seed.userId, 'Tea', 100, '', seed.snacks, `${day(2)}T08:00:00`, {accountId: seed.bank});
  const [first] = await getAccountCounts(seed.userId, seed.bank);
  expect(first?.gap).toBe(0);
});

it('says whether any entry is dated after a count, up to a day', async () => {
  expect(await hasEntriesBetween(seed.userId, seed.fund, day(1), day(20))).toBe(false);
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.fund,
    amount: 50,
    date: day(5),
    note: '',
  });
  expect(await hasEntriesBetween(seed.userId, seed.fund, day(1), day(20))).toBe(true);
  expect(await hasEntriesBetween(seed.userId, seed.fund, day(5), day(20))).toBe(false);
});

it('a person is an account: balance, period and rows, each through the account it named', async () => {
  const yuva = await services.createDebtor('Yuva', seed.userId, null, 'Friends', null);
  await createDebt(seed.userId, 20_000, '', yuva, `${day(1)}T10:00:00`, 'Lend', {accountId: seed.bank});
  await createDebt(seed.userId, 8000, 'back', yuva, `${day(4)}T10:00:00`, 'Borrow');
  await createDebt(seed.userId, 1200, '', yuva, `${day(12)}T10:00:00`, 'Lend', {accountId: seed.bank});
  expect(await getPersonBalances(seed.userId, day(21))).toEqual([
    expect.objectContaining({debtorId: yuva, name: 'Yuva', heading: 'Friends', balance: 13_200}),
  ]);
  expect(await getPersonPeriod(seed.userId, yuva, day(2), day(21))).toMatchObject({
    start: 20_000,
    end: 13_200,
    moves: -6800,
    received: 0,
    spent: 0,
  });
  expect(await getPersonEntries(seed.userId, yuva, day(2), day(21))).toEqual([
    expect.objectContaining({kind: 'personIn', amount: 1200, label: 'HDFC'}),
    // No account named: it went through the default account (§19 G2 reading (a)).
    expect.objectContaining({kind: 'personOut', amount: -8000, label: 'Cash', note: 'back'}),
  ]);
});

it('an entry carries its category, a move its note', async () => {
  await services.createExpense(seed.userId, 'Tea', 10, '', seed.snacks, `${day(6)}T08:00:00`, {accountId: seed.bank});
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.card,
    amount: 500,
    date: day(6),
    note: 'Card bill',
  });
  const entries = await getAccountEntries(seed.userId, seed.bank, null, day(30));
  expect(entries).toEqual(
    expect.arrayContaining([
      expect.objectContaining({kind: 'expense', label: 'Tea', category: expect.objectContaining({name: 'Snacks'})}),
      expect.objectContaining({kind: 'transferOut', label: 'Amex', note: 'Card bill'}),
    ]),
  );
});

it('deletes an account nothing names; one an entry names, or the default, is refused', async () => {
  const spare = await createAccount(seed.userId, {
    name: 'Spare',
    type: 'bank',
    openingBalance: 0,
    openingDate: null,
    icon: '',
    color: '',
  });
  expect(await isAccountNamed(spare)).toBe(false);
  await deleteAccount(spare);
  expect(await getAccountById(spare)).toBeNull();

  await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9100, date: day(3), note: ''});
  expect(await isAccountNamed(seed.fund)).toBe(true);
  await expect(deleteAccount(seed.fund)).rejects.toEqual(new AccountRuleError('inUse'));
  await expect(deleteAccount(seed.cash)).rejects.toEqual(new AccountRuleError('defaultCannotBeDeleted'));
  expect(await getAccountById(seed.fund)).not.toBeNull();
});

// Audit 2026-12-24, B156 (ruling A1): a row dated on the check's own day and made after it moves the
// balance, so "entries since" must say so; a row of that day made before the check is inside it.
describe('B156: entries since a check made today', () => {
  const at = (hour: number) => new Date(2026, 10, 10, hour).getTime();
  afterEach(() => jest.useRealTimers());

  it('a move made after the value update, dated the same day, is an entry since', async () => {
    jest.useFakeTimers({now: at(8), advanceTimers: true});
    seed = await seedAccounts(); // again, made on the clock the test sets
    const move = () =>
      createTransfer(seed.userId, {
        fromAccountId: seed.bank,
        toAccountId: seed.fund,
        amount: 500,
        date: day(10),
        note: '',
      });
    await move(); // 08:00, before the update: inside it
    jest.setSystemTime(at(9));
    await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9700, date: day(10), note: ''});
    expect(await hasEntriesBetween(seed.userId, seed.fund, day(10), day(10))).toBe(false);
    expect(await hasEntriesBetween(seed.userId, seed.fund, day(10), day(12))).toBe(false);
    jest.setSystemTime(at(10));
    await move();
    expect((await getAccountBalance(seed.userId, seed.fund, day(10))).balance).toBe(10200);
    expect(await hasEntriesBetween(seed.userId, seed.fund, day(10), day(10))).toBe(true);
    expect(await hasEntriesBetween(seed.userId, seed.fund, day(10), day(12))).toBe(true);
    // The other end has no check that day: nothing is "since" anything there.
    expect(await hasEntriesBetween(seed.userId, seed.bank, day(10), day(10))).toBe(false);
  });

  it('a back-dated update holds every row of its day', async () => {
    jest.useFakeTimers({now: at(8), advanceTimers: true});
    seed = await seedAccounts(); // again, made on the clock the test sets
    await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9700, date: day(5), note: ''});
    jest.setSystemTime(at(10));
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.fund,
      amount: 500,
      date: day(5),
      note: '',
    });
    expect((await getAccountBalance(seed.userId, seed.fund, day(10))).balance).toBe(9700);
    expect(await hasEntriesBetween(seed.userId, seed.fund, day(5), day(10))).toBe(false);
  });
});
