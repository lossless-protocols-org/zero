/**
 * Audit 2026-11-29 H1, owner answer 2: every debt row stores its account when
 * it is written (the one chosen, else the default at that moment), so
 * changing the default account later moves nothing. Figures are worked by
 * hand here, never by the positions oracle. Real LokiJS database.
 */
import {Q} from '@nozbe/watermelondb';
import {database} from '../../src/data/database/database';
import {createAccount, setDefaultAccount} from '../../src/data/services/accountService';
import {createDebt, updateDebtById} from '../../src/data/services/debtService';
import {settlePerson} from '../../src/data/services/settleService';
import {getAccountBalance, getNetWorth} from '../../src/data/services/netWorthService';
import type {IsoDay} from '../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import * as services from '../harness/services';

const TODAY = '2026-11-29' as IsoDay; // the tests' days are YYYY-MM-DD

let seed: AccountsSeed;
let savings = '';
let ravi = '';

const balanceOf = async (accountId: string) => (await getAccountBalance(seed.userId, accountId, TODAY)).balance;
const accountOf = async (debtId: string) =>
  (
    (await database.get('debts').query(Q.where('id', debtId)).unsafeFetchRaw()) as Array<{
      account_id: string | null;
    }>
  )[0]?.account_id; // a raw debts row

beforeEach(async () => {
  // Cash (default, empty), HDFC 5,000 from the start, Amex −1,500, Index fund 9,000.
  seed = await seedAccounts();
  savings = await createAccount(seed.userId, {
    name: 'Savings',
    type: 'bank',
    openingBalance: 7000,
    openingDate: '2026-11-08',
    icon: 'landmark',
    color: '#224466',
  });
  ravi = await services.createDebtor('Ravi', seed.userId, 'user', 'Person', '#222222');
});

it('H1: making Savings the default leaves a lend written on HDFC where it was, and net worth at 19,500', async () => {
  await setDefaultAccount(seed.bank);
  await createDebt(seed.userId, 1000, 'Lent', ravi, '2026-11-05T10:00:00', 'Lend');
  // HDFC 5,000 − 1,000 = 4,000. Net worth: 4,000 + 0 (Cash) − 1,500 + 9,000 + 7,000 + 1,000 (Ravi owes) = 19,500.
  expect(await balanceOf(seed.bank)).toBe(4000);
  expect((await getNetWorth(seed.userId, TODAY)).total).toBe(19500);

  await setDefaultAccount(savings);
  expect(await balanceOf(seed.bank)).toBe(4000);
  // Savings: 7,000 as of 8 Nov, and the lend of the 5th is not its.
  expect(await balanceOf(savings)).toBe(7000);
  expect((await getNetWorth(seed.userId, TODAY)).total).toBe(19500);
});

describe('every write stores an account', () => {
  it('createDebt with none chosen stores the default of that moment; a chosen one is kept', async () => {
    const none = await createDebt(seed.userId, 100, '', ravi, '2026-11-05T10:00:00', 'Lend');
    expect(await accountOf(none)).toBe(seed.cash);
    await setDefaultAccount(seed.bank);
    const later = await createDebt(seed.userId, 100, '', ravi, '2026-11-06T10:00:00', 'Borrow', {accountId: null});
    expect(await accountOf(later)).toBe(seed.bank);
    expect(await accountOf(none)).toBe(seed.cash);
    const chosen = await createDebt(seed.userId, 100, '', ravi, '2026-11-06T10:00:00', 'Borrow', {
      accountId: savings,
    });
    expect(await accountOf(chosen)).toBe(savings);
  });

  it('updateDebtById: "none" stores the default of that moment; left out, the account is untouched', async () => {
    const id = await createDebt(seed.userId, 100, '', ravi, '2026-11-05T10:00:00', 'Lend', {accountId: savings});
    await setDefaultAccount(seed.bank);
    await updateDebtById(id, 120);
    expect(await accountOf(id)).toBe(savings);
    await updateDebtById(id, undefined, undefined, undefined, undefined, null);
    expect(await accountOf(id)).toBe(seed.bank);
  });

  it('a settle-up paid back naming no account stores the default of that moment', async () => {
    await createDebt(seed.userId, 1000, 'Lent', ravi, '2026-11-05T10:00:00', 'Lend', {accountId: seed.bank});
    await setDefaultAccount(savings);
    await settlePerson(seed.userId, {
      debtorId: ravi,
      amount: 1000,
      date: '2026-11-20T10:00:00',
      way: 'paidBack',
      accountId: null,
      description: 'Settled',
      title: 'Ravi',
    });
    const rows = (await database.get('debts').query(Q.where('type', 'Borrow')).unsafeFetchRaw()) as Array<{
      account_id: string | null;
    }>; // raw debts rows
    expect(rows.map(row => row.account_id)).toEqual([savings]);
  });
});
