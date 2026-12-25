/**
 * QA (2026-11-22, data and settings): one rich record through the real
 * services, touching every table and every reference a backup carries:
 * a month start day, extra expense and income categories, priced and unpriced
 * accounts with headings, an archived account, a refund to another account, a
 * transfer, both kinds of checkpoint, recurring rules (expense, income,
 * transfer, varying amount) with the rows they made, debts through an account
 * and without one, people under headings, overall, category and recurring
 * budgets. Not a test: helpers for the *.qa.test files beside it.
 */
import {store} from '../../src/store/store';
import {resetSession} from '../../src/store/rootReducer';
import {createUser, setMonthStartDay} from '../../src/data/services/userService';
import {createCurrency} from '../../src/data/services/currencyService';
import {createCategory} from '../../src/data/services/categoryService';
import {createAccount, setAccountArchived} from '../../src/data/services/accountService';
import {createExpense} from '../../src/data/services/expenseService';
import {createRefund} from '../../src/data/services/refundService';
import {createIncome} from '../../src/data/services/incomeService';
import {createTransfer} from '../../src/data/services/transferService';
import {acceptCheckpoint} from '../../src/data/services/checkpointService';
import {createDebtor} from '../../src/data/services/debtorService';
import {createDebt} from '../../src/data/services/debtService';
import {upsertBudget} from '../../src/data/services/budgetService';
import {createRule, materialiseDue} from '../../src/data/services/recurringService';
import {deleteAllData} from '../../src/data/services/deleteService';
import {defaultAccountId} from '../../src/data/database/defaultAccount';
import {defaultIncomeCategoryId} from '../../src/data/database/defaultIncomeCategory';
import {getAllData} from '../../src/data/services/getService';
import {getAccountBalance} from '../../src/data/services/netWorthService';
import {validateExportEnvelope} from '../../src/data/backup/export/validate';
import {upgradeExportData} from '../../src/data/backup/export/upgrader';
import {buildBackupJson} from '../../src/data/backup/export/exportFiles';
import type {ExportData} from '../../src/data/backup/export/format';
import type {IsoDay} from '../../src/domain/types';

export interface RichRecord {
  userId: string;
  cash: string;
  bank: string;
  card: string;
  fund: string;
  oldWallet: string;
  food: string;
  fuel: string;
  salary: string;
  otherIncome: string;
  priya: string;
  amit: string;
}

const day = (value: string): IsoDay => value as IsoDay; // the literals below are real YYYY-MM-DD days

export const seedRichRecord = async (): Promise<RichRecord> => {
  await deleteAllData();
  store.dispatch(resetSession());
  const userId = await createUser('Ravi', 'ravi@example.com');
  await createCurrency('INR', '₹', 'Indian Rupee', userId);
  await setMonthStartDay(userId, 25);
  const cash = defaultAccountId(userId);
  const otherIncome = defaultIncomeCategoryId(userId);
  const food = await createCategory('Food', userId, 'pizza', '#111111', 'expense');
  const fuel = await createCategory('Fuel', userId, 'car', '#222222', 'expense');
  const salary = await createCategory('Salary', userId, 'wallet', '#333333', 'income');

  const account = (
    name: string,
    type: 'bank' | 'card' | 'investment' | 'wallet',
    openingBalance: number,
    openingDate: string | null,
    kind: string,
  ) => createAccount(userId, {name, type, openingBalance, openingDate, icon: 'landmark', color: '#224466', kind});
  const bank = await account('HDFC', 'bank', 50000, '2026-08-01', 'Savings');
  const card = await account('Amex', 'card', -1500, null, 'Cards');
  const fund = await account('Index fund', 'investment', 9000, '2026-08-01', 'Funds');
  const oldWallet = await account('Old wallet', 'wallet', 250, null, '');

  // Expenses on three accounts; a refund to another account and one to its own.
  const groceries = await createExpense(userId, 'Groceries', 1200, 'weekly', food, '2026-09-10T10:00:00', {
    accountId: bank,
  });
  await createRefund(groceries, {amount: 200, date: '2026-09-12T09:00:00', note: 'returned', accountId: card});
  const petrol = await createExpense(userId, 'Petrol', 450.5, '', fuel, '2026-10-03T08:00:00');
  await createRefund(petrol, {amount: 50, date: '2026-10-04T08:00:00', note: ''});
  await createExpense(userId, 'Dinner, "party"', 999.99, 'a, b', food, '2026-10-20T21:00:00', {accountId: card});
  await createExpense(userId, 'Wallet snack', 30, '', food, '2026-09-02T08:00:00', {accountId: oldWallet});

  await createIncome(userId, {
    categoryId: salary,
    amount: 80000,
    date: day('2026-09-28'),
    note: 'Sept pay',
    accountId: bank,
  });
  await createIncome(userId, {categoryId: otherIncome, amount: 500, date: day('2026-10-02'), note: ''});

  await createTransfer(userId, {
    fromAccountId: bank,
    toAccountId: fund,
    amount: 5000,
    date: day('2026-09-15'),
    note: 'SIP',
  });
  await createTransfer(userId, {
    fromAccountId: bank,
    toAccountId: card,
    amount: 1500,
    date: day('2026-10-01'),
    note: '',
  });

  // People under headings; a lend through an account, a borrow and a lend through none.
  const priya = await createDebtor('Priya', userId, 'user', 'Friends', '#445566');
  const amit = await createDebtor('Amit', userId, 'user', 'Family', '#556677');
  await createDebt(userId, 2000, 'Lunch', priya, '2026-10-10T12:00:00', 'Lend', {accountId: bank});
  await createDebt(userId, 300, 'Cab', priya, '2026-10-12T12:00:00', 'Borrow');
  await createDebt(userId, 700, 'Books', amit, '2026-09-20T12:00:00', 'Lend');

  await upsertBudget(userId, 40000, {kind: 'month', yearMonth: '2026-10'});
  await upsertBudget(userId, 30000, {kind: 'recurring', start: '2026-09'});
  await upsertBudget(userId, 5000, {kind: 'month', yearMonth: '2026-10'}, {budgetType: 'category', categoryId: food});

  // Rules and the rows they made.
  const base = {interval: 1, endDate: null, remindDaysBefore: null, cadence: 'monthly' as const};
  await createRule(
    userId,
    {
      ...base,
      target: 'expense',
      title: 'Rent',
      categoryId: food,
      accountId: bank,
      toAccountId: null,
      amount: 18000,
      startDate: '2026-09-01',
      remindDaysBefore: 2,
    },
    day('2026-09-01'),
  );
  await createRule(
    userId,
    {
      ...base,
      target: 'income',
      title: 'Freelance',
      categoryId: salary,
      accountId: bank,
      toAccountId: null,
      amount: 7000,
      startDate: '2026-09-05',
    },
    day('2026-09-01'),
  );
  await createRule(
    userId,
    {
      ...base,
      target: 'transfer',
      title: 'SIP',
      categoryId: '',
      accountId: bank,
      toAccountId: fund,
      amount: 2500,
      startDate: '2026-09-07',
      endDate: '2027-09-07',
    },
    day('2026-09-01'),
  );
  await createRule(
    userId,
    {
      ...base,
      target: 'expense',
      title: 'Electricity',
      categoryId: fuel,
      accountId: cash,
      toAccountId: null,
      amount: null,
      startDate: '2026-09-15',
    },
    day('2026-09-01'),
  );
  for (const today of ['2026-09-07', '2026-10-07']) {
    await materialiseDue(userId, day(today));
  }

  // Counts: a value on the fund (a revaluation) and a bank balance off by 123.45 (an adjustment).
  await acceptCheckpoint(userId, {accountId: fund, balance: 15000, date: day('2026-10-31'), note: 'statement'});
  const derived = (await getAccountBalance(userId, bank, '2026-10-31')).balance;
  await acceptCheckpoint(userId, {accountId: bank, balance: derived - 123.45, date: day('2026-10-31'), note: ''});

  await setAccountArchived(oldWallet, true);
  return {userId, cash, bank, card, fund, oldWallet, food, fuel, salary, otherIncome, priya, amit};
};

/** The backup file the app would write now (the envelope as text), or a throw saying why not. */
export const backupText = async (): Promise<string> => {
  const built = await buildBackupJson(getAllData);
  if (!built.ok) {
    throw new Error(`backup refused: ${built.reason}${built.reason === 'invalid' ? ` ${built.detail ?? ''}` : ''}`);
  }
  return built.json;
};

/** A backup's `data` as the restore reads it: validated and upgraded. */
export const restorable = (json: unknown): ExportData => {
  const validation = validateExportEnvelope(json);
  if (!validation.success || !validation.data) {
    throw new Error(validation.error ?? 'did not validate');
  }
  return upgradeExportData(validation.data);
};

/** Only the data part of a backup text, as compact JSON (the envelope's key differs every time). */
export const dataOf = (text: string): string => JSON.stringify((JSON.parse(text) as {data: unknown}).data); // a text this suite wrote
