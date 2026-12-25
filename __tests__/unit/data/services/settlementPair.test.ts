/**
 * NEW-1, owner ruling D-M: a let-go settlement is two rows written in one
 * batch, the debt row ("Settled up") and an expense (they owed you) or a
 * money in (you owed them). They are linked (debts.flow_id, schema v6), so
 * they move together: an edit of either moves the other's amount, date and
 * account, and a delete of either deletes both, in one write. A paid-back
 * settlement has no pair and nothing about it changes. The link survives a
 * backup round trip, and a v6 backup without it (year.json) still restores.
 * Real LokiJS database.
 */
import {readFileSync} from 'node:fs';
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../src/data/database/database';
import type {Debt} from '../../../../src/data/database/models/Debt';
import type {Expense} from '../../../../src/data/database/models/Expense';
import type {Income} from '../../../../src/data/database/models/Income';
import {defaultIncomeCategoryId} from '../../../../src/data/database/defaultIncomeCategory';
import {settlePerson, type SettleInput} from '../../../../src/data/services/settleService';
import {deleteDebtById, getDebtById, updateDebtById} from '../../../../src/data/services/debtService';
import {deleteExpenseById, updateExpenseById} from '../../../../src/data/services/expenseService';
import {deleteIncome, updateIncome} from '../../../../src/data/services/incomeService';
import {getLinkedEntry} from '../../../../src/data/services/settlementPair';
import {getAllData} from '../../../../src/data/services/getService';
import {importAllData} from '../../../../src/data/services/importService';
import {getPersonBalances} from '../../../../src/data/services/netWorthService';
import {validateExportEnvelope} from '../../../../src/data/backup/export/validate';
import {upgradeExportData} from '../../../../src/data/backup/export/upgrader';
import {CURRENT_EXPORT_VERSION, type ExportData} from '../../../../src/data/backup/export/format';
import {generateUniqueKey} from '../../../../src/data/backup/export/key';
import * as services from '../../../harness/services';
import {fromRoot} from '../../../harness/paths';

const DAY = '2026-11-21';
const WHEN = `${DAY}T10:00:00`;

let userId = '';
let gifts = '';
let friend = '';

const settle = (input: Partial<SettleInput>) =>
  settlePerson(userId, {
    debtorId: friend,
    amount: 2000,
    date: WHEN,
    way: 'letGo',
    description: 'Settled up',
    title: 'Mira',
    ...input,
  });

const settlementRows = () =>
  database.get<Debt>('debts').query(Q.where('debtor_id', friend), Q.where('description', 'Settled up')).fetch();
const expenses = () => database.get<Expense>('expenses').query().fetch();
const incomes = () => database.get<Income>('incomes').query().fetch();
const balanceOf = async () =>
  (await getPersonBalances(userId, DAY)).find(person => person.debtorId === friend)?.balance ?? NaN;

const validated = (envelope: unknown): ExportData => {
  const validation = validateExportEnvelope(envelope);
  if (!validation.success || !validation.data) {
    throw new Error(validation.error ?? 'did not validate');
  }
  return upgradeExportData(validation.data);
};

beforeEach(async () => {
  await services.deleteAllData();
  userId = await services.createUser('Asha', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  gifts = await services.createCategory('Gifts', userId, 'gift', '#111111', 'expense');
  friend = await services.createDebtor('Mira', userId, 'user', 'Friends', '#222222');
});

describe('they owe you 5,000 and you let 2,000 go', () => {
  let debtId = '';
  let expenseId = '';

  beforeEach(async () => {
    await services.createDebt(userId, 5000, 'Lent', friend, '2026-11-10T10:00:00', 'Lend');
    await settle({categoryId: gifts});
    const [debt] = await settlementRows();
    const [expense] = await expenses();
    debtId = debt?.id ?? '';
    expenseId = expense?.id ?? '';
  });

  it('let go writes the link: the settlement row names its expense', async () => {
    expect(expenseId).not.toBe('');
    expect((await getDebtById(debtId))?.flowId).toBe(expenseId);
    expect(await getLinkedEntry({kind: 'debt', id: debtId})).toEqual({
      kind: 'expense',
      id: expenseId,
      title: 'Mira',
      amount: 2000,
    });
    expect(await getLinkedEntry({kind: 'expense', id: expenseId})).toEqual({
      kind: 'debt',
      id: debtId,
      title: 'Settled up',
      amount: 2000,
    });
  });

  it('deleting the settlement row deletes its expense too: they owe 5,000 again and Spent loses the 2,000', async () => {
    await deleteDebtById(debtId);
    expect(await settlementRows()).toHaveLength(0);
    expect(await expenses()).toHaveLength(0);
    expect(await balanceOf()).toBe(5000);
  });

  it('deleting the expense deletes the settlement row too', async () => {
    await deleteExpenseById(expenseId);
    expect(await expenses()).toHaveLength(0);
    expect(await settlementRows()).toHaveLength(0);
    expect(await balanceOf()).toBe(5000);
  });

  it('editing the settlement row moves the expense: amount and date', async () => {
    await updateDebtById(debtId, 1500, undefined, '2026-11-20T09:00:00');
    const [expense] = await expenses();
    expect([expense?.amount, expense?.date]).toEqual([1500, '2026-11-20T09:00:00']);
    expect(await balanceOf()).toBe(3500);
  });

  it('editing the expense moves the settlement row: amount and date', async () => {
    await updateExpenseById(expenseId, undefined, undefined, 1200, undefined, '2026-11-19T08:00:00');
    const debt = await getDebtById(debtId);
    expect([debt?.amount, debt?.date]).toEqual([1200, '2026-11-19T08:00:00']);
    expect(await balanceOf()).toBe(3800);
  });

  it('an unrelated expense of the same day and amount is never touched', async () => {
    const other = await services.createExpense(userId, 'Mira', 2000, '', gifts, WHEN);
    await deleteDebtById(debtId);
    expect((await expenses()).map(e => e.id)).toEqual([other]);
  });
});

describe('you owe them 4,000 and they let it go', () => {
  let debtId = '';
  let incomeId = '';

  beforeEach(async () => {
    await services.createDebt(userId, 4000, 'Borrowed', friend, '2026-11-10T10:00:00', 'Borrow');
    await settle({amount: 4000, categoryId: defaultIncomeCategoryId(userId)});
    debtId = (await settlementRows())[0]?.id ?? '';
    incomeId = (await incomes())[0]?.id ?? '';
  });

  it('the settlement row names its money in', async () => {
    expect(incomeId).not.toBe('');
    expect((await getDebtById(debtId))?.flowId).toBe(incomeId);
    expect(await getLinkedEntry({kind: 'income', id: incomeId})).toMatchObject({kind: 'debt', id: debtId});
  });

  it('deleting either deletes both', async () => {
    await deleteIncome(incomeId);
    expect(await incomes()).toHaveLength(0);
    expect(await settlementRows()).toHaveLength(0);
    expect(await balanceOf()).toBe(-4000);
  });

  it('editing the money in moves the settlement row; the row keeps its time of day', async () => {
    await updateIncome(incomeId, {amount: 3000, date: '2026-11-18'});
    const debt = await getDebtById(debtId);
    expect([debt?.amount, debt?.date]).toEqual([3000, '2026-11-18T10:00:00']);
  });

  it('editing the settlement row moves the money in, as a day', async () => {
    await updateDebtById(debtId, 3500, undefined, '2026-11-17T22:00:00');
    const [income] = await incomes();
    expect([income?.amount, income?.date]).toEqual([3500, '2026-11-17']);
  });
});

it('a paid-back settlement has no pair: deleting it touches nothing else', async () => {
  await services.createDebt(userId, 5000, 'Lent', friend, '2026-11-10T10:00:00', 'Lend');
  const lunch = await services.createExpense(userId, 'Mira', 2000, '', gifts, WHEN);
  await settle({way: 'paidBack', accountId: null});
  const [debt] = await settlementRows();
  expect((await getDebtById(debt?.id ?? ''))?.flowId ?? null).toBeNull();
  expect(await getLinkedEntry({kind: 'debt', id: debt?.id ?? ''})).toBeNull();
  expect(await getLinkedEntry({kind: 'expense', id: lunch})).toBeNull();
  await updateDebtById(debt?.id ?? '', 1000);
  await deleteDebtById(debt?.id ?? '');
  expect((await expenses()).map(e => [e.id, e.amount])).toEqual([[lunch, 2000]]);
});

it('a backup round trip keeps the link', async () => {
  await services.createDebt(userId, 5000, 'Lent', friend, '2026-11-10T10:00:00', 'Lend');
  await settle({categoryId: gifts});
  await services.createDebt(userId, 4000, 'Borrowed', friend, '2026-11-11T10:00:00', 'Borrow');
  const draft = await getAllData();
  const written = JSON.stringify(draft);
  expect(written).toContain('"settlement":"s1"');
  await importAllData(
    validated(JSON.parse(JSON.stringify({key: generateUniqueKey(), version: CURRENT_EXPORT_VERSION, data: draft}))),
  );
  // The next backup is the same file.
  expect(JSON.stringify(await getAllData())).toBe(written);
  const [debt] = await database.get<Debt>('debts').query(Q.where('description', 'Settled up')).fetch();
  const [expense] = await expenses();
  expect(debt?.flowId).toBe(expense?.id);
  // The rows really are paired again: deleting one takes the other.
  await deleteDebtById(debt?.id ?? '');
  expect(await expenses()).toHaveLength(0);
});

it('restores a v6 backup written before the link existed (a made-up one: 5 people, 27 debts)', async () => {
  const file: unknown = JSON.parse(
    readFileSync(fromRoot('__tests__', 'fixtures', 'v6-backup-before-settlement-link.json'), 'utf8'),
  );
  const result = await importAllData(validated(file));
  expect(result.stats.debts).toBe(27);
  const linked = await database
    .get<Debt>('debts')
    .query(Q.where('flow_id', Q.notEq(null)))
    .fetchCount();
  expect(linked).toBe(0);
}, 120_000);
