/**
 * Accounts as Pro data kept (law L9, P8): counted, and removed only on
 * request. Removal moves every entry and every debt to the default account,
 * deletes transfers, checkpoints and the other accounts, and changes no
 * money figure Free shows. An income on another account in an
 * extra income category is changed by both parts in one update.
 * Real LokiJS database.
 */
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../src/data/database/database';
import {defaultAccountId} from '../../../../src/data/database/defaultAccount';
import {defaultIncomeCategoryId} from '../../../../src/data/database/defaultIncomeCategory';
import {accountsPart} from '../../../../src/data/services/accountsFold';
import {countKeptProData, countKeptProDataByKind, removeProData} from '../../../../src/data/services/proDataService';
import {getPersonBalances} from '../../../../src/data/services/netWorthService';
import {createAccount, setAccountArchived} from '../../../../src/data/services/accountService';
import {createTransfer} from '../../../../src/data/services/transferService';
import {acceptCheckpoint} from '../../../../src/data/services/checkpointService';
import {createRefund} from '../../../../src/data/services/refundService';
import {createDebt} from '../../../../src/data/services/debtService';
import type {Debt} from '../../../../src/data/database/models/Debt';
import {getMonthSummary} from '../../../../src/data/services/periodSummaryService';
import {seedCategory} from '../../../harness/seedCategory';
import * as services from '../../../harness/services';
import {periodFor} from '../../../../src/domain/period';

let userId = '';
let food = '';
let cash = '';

const raw = async (table: string) =>
  (await database.get(table).query().unsafeFetchRaw()) as Array<Record<string, unknown>>;

beforeEach(async () => {
  await services.deleteAllData();
  userId = await services.createUser('Asha', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  food = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
  cash = defaultAccountId(userId);
});

it('an install that never had Pro has nothing kept', async () => {
  expect(await accountsPart.count()).toBe(0);
  await services.createExpense(userId, 'Lunch', 250, '', food, '2026-11-02T13:00:00');
  expect(await countKeptProData()).toBe(0);
});

it('counts every other account (archived too), every transfer and every checkpoint', async () => {
  const bank = await createAccount(userId, {
    name: 'HDFC',
    type: 'bank',
    openingBalance: 0,
    openingDate: null,
    icon: '',
    color: '',
  });
  const old = await createAccount(userId, {
    name: 'Old',
    type: 'bank',
    openingBalance: 0,
    openingDate: null,
    icon: '',
    color: '',
  });
  await setAccountArchived(old, true);
  await createTransfer(userId, {fromAccountId: cash, toAccountId: bank, amount: 10, date: '2026-11-06', note: ''});
  await acceptCheckpoint(userId, {accountId: bank, balance: 5, date: '2026-11-07', note: ''});
  expect(await accountsPart.count()).toBe(4);
});

it('removal leaves one account and every entry on it, and no money figure moves', async () => {
  const bank = await createAccount(userId, {
    name: 'HDFC',
    type: 'bank',
    openingBalance: 900,
    openingDate: null,
    icon: '',
    color: '',
  });
  const debtor = await services.createDebtor('Rohit', userId, 'user', 'Person', '#222222');
  await seedCategory(database, 'bonus', {userId, kind: 'income', name: 'Bonus'});
  // After the default income category, so it is the extra one Free folds in.
  await database.write(async () => {
    await (
      await database.get('categories').find('bonus')
    ).update(c => {
      (c._raw as unknown as {sort_order: number}).sort_order = 99;
    });
  });
  const shoes = await services.createExpense(userId, 'Shoes', 3000, '', food, '2026-11-03T18:00:00', {accountId: bank});
  await createRefund(shoes, {amount: 1000, date: '2026-11-04T10:00:00', note: ''});
  await services.createIncome(userId, {
    categoryId: 'bonus',
    amount: 500,
    date: '2026-11-05',
    note: '',
    accountId: bank,
  });
  await services.createIncome(userId, {
    categoryId: defaultIncomeCategoryId(userId),
    amount: 700,
    date: '2026-11-05',
    note: 'pay',
  });
  await createDebt(userId, 200, '', debtor, '2026-11-08', 'Lend', {accountId: bank});
  // A damaged row naming no account (H1: no write makes one) is stamped too.
  await database.write(async () => {
    await database.get<Debt>('debts').create(d => {
      d.description = '';
      d.amount = 50;
      d.debtorId = debtor;
      d.userId = userId;
      d.date = '2026-11-09';
      d.type = 'Borrow';
      d.accountId = null;
    });
  });
  await createTransfer(userId, {fromAccountId: cash, toAccountId: bank, amount: 10, date: '2026-11-06', note: ''});
  await acceptCheckpoint(userId, {accountId: bank, balance: 5, date: '2026-11-07', note: ''});
  const before = await getMonthSummary(userId, periodFor('2026-11'));

  await removeProData();

  expect((await raw('accounts')).map(a => a['id'])).toEqual([cash]);
  for (const table of ['expenses', 'refunds', 'incomes']) {
    expect(new Set((await raw(table)).map(row => row['account_id']))).toEqual(new Set([cash]));
  }
  // Debts move to the default account, as entries do: a debt names an account from its write on (H1).
  expect((await raw('debts')).map(d => d['account_id'])).toEqual([cash, cash]);
  expect(await raw('transfers')).toEqual([]);
  expect(await raw('checkpoints')).toEqual([]);
  // The income both parts changed: onto the default account and into the one income category, its name kept as the note.
  const bonus = (await raw('incomes')).find(i => i['amount'] === 500);
  expect(bonus).toMatchObject({account_id: cash, category_id: defaultIncomeCategoryId(userId), note: 'Bonus'});
  expect(await getMonthSummary(userId, periodFor('2026-11'))).toEqual(before);
  expect(await countKeptProData()).toBe(0);
  expect(await database.get('categories').query(Q.where('kind', 'income')).fetchCount()).toBe(1);
});

describe('what removal does to a card, a loan and a person (audit 2026-11-29 H3)', () => {
  it('a card with a balance goes and its spending stays on the default; Free’s month is unchanged', async () => {
    const card = await createAccount(userId, {
      name: 'Amex',
      type: 'card',
      openingBalance: -1500,
      openingDate: null,
      icon: '',
      color: '',
    });
    await services.createExpense(userId, 'Dinner', 300, '', food, '2026-11-03T20:00:00', {accountId: card});
    const before = await getMonthSummary(userId, periodFor('2026-11'));
    expect(await countKeptProDataByKind()).toEqual([{kind: 'accounts', count: 1}]);
    await removeProData();
    expect((await raw('accounts')).map(a => a['id'])).toEqual([cash]);
    expect((await raw('expenses')).map(e => [e['amount'], e['account_id']])).toEqual([[300, cash]]);
    expect(await getMonthSummary(userId, periodFor('2026-11'))).toEqual(before);
  });

  it('a loan with a balance goes with its repayment move; Free’s month is unchanged', async () => {
    const loan = await createAccount(userId, {
      name: 'Car loan',
      type: 'loan',
      openingBalance: -20000,
      openingDate: null,
      icon: '',
      color: '',
    });
    await createTransfer(userId, {fromAccountId: cash, toAccountId: loan, amount: 1000, date: '2026-11-04', note: ''});
    const before = await getMonthSummary(userId, periodFor('2026-11'));
    expect(await countKeptProDataByKind()).toEqual([
      {kind: 'accounts', count: 1},
      {kind: 'transfers', count: 1},
    ]);
    await removeProData();
    expect((await raw('accounts')).map(a => a['id'])).toEqual([cash]);
    expect(await raw('transfers')).toEqual([]);
    expect(await getMonthSummary(userId, periodFor('2026-11'))).toEqual(before);
  });

  it('a person is never removed: Ravi and the 5,000 lent to him through HDFC stay, on the default', async () => {
    const bank = await createAccount(userId, {
      name: 'HDFC',
      type: 'bank',
      openingBalance: 0,
      openingDate: null,
      icon: '',
      color: '',
    });
    const ravi = await services.createDebtor('Ravi', userId, 'user', 'Friends', '#222222');
    await createDebt(userId, 5000, '', ravi, '2026-11-08T10:00:00', 'Lend', {accountId: bank});
    // Only the account counts as Pro data; the person and the debt are not.
    expect(await countKeptProDataByKind()).toEqual([{kind: 'accounts', count: 1}]);
    await removeProData();
    expect((await raw('debtors')).map(d => [d['title'], d['type']])).toEqual([['Ravi', 'Friends']]);
    expect((await raw('debts')).map(d => [d['amount'], d['account_id']])).toEqual([[5000, cash]]);
    expect((await getPersonBalances(userId, '2026-11-30')).map(p => [p.name, p.balance])).toEqual([['Ravi', 5000]]);
  });
});

it('a user with no default account keeps their accounts: there is nowhere to move entries to', async () => {
  const bank = await createAccount(userId, {
    name: 'HDFC',
    type: 'bank',
    openingBalance: 0,
    openingDate: null,
    icon: '',
    color: '',
  });
  await database.write(async () => {
    await (await database.get('accounts').find(cash)).destroyPermanently();
  });
  await removeProData();
  expect((await raw('accounts')).map(a => a['id'])).toEqual([bank]);
});
