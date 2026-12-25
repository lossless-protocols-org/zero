/**
 * QA 2026-11-22 (zero 3.0, logic layer): expenses, refunds, money in, budgets
 * and the daily allowance, month periods, through the real hooks and services
 * on the LokiJS database. Bug cases are `it.failing('<ID> …')`: green while
 * the bug exists, red once it is fixed. Bug sheet: references/qa/bugs/entries-recurring.md.
 */
import {act, waitFor} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {createAccount, setAccountArchived} from '../../src/data/services/accountService';
import {
  createExpense,
  deleteExpenseById,
  getAllExpensesByMonth,
  getExpenseAccountId,
  getExpenseById,
  updateExpenseById,
} from '../../src/data/services/expenseService';
import {createRefund, getRefundsByExpense, updateRefund} from '../../src/data/services/refundService';
import {createIncome, getIncomeById, getIncomesByMonth} from '../../src/data/services/incomeService';
import {createRule} from '../../src/data/services/recurringService';
import {useExpenseForm} from '../../src/features/spending/hooks/useExpenseForm';
import {useIncomeForm} from '../../src/features/money/hooks/useIncomeForm';
import {useIncomeCategories} from '../../src/ui/hooks/useIncomeCategories';
import {budgetStatus, computeDailyAllowance} from '../../src/domain/budgetMath';
import {daysIn, lastDayOf, periodFor, periodKeyOf} from '../../src/domain/period';
import {store} from '../../src/store/store';
import {fetchCategories} from '../../src/store/slices/categoryDataSlice';
import type {IsoDay} from '../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import {resetEntitlement, setEntitlement} from '../harness/mocks/entitlement';
import {renderHookInApp} from '../harness/render';
import * as services from '../harness/services';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../harness/mocks/focusEffect'),
}));
jest.mock('../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../src/pro/entitlementStore', () => require('../harness/mocks/entitlement').entitlementStoreMock());

const NOW = new Date(2026, 10, 22, 10, 0, 0);
let seed: AccountsSeed;

beforeEach(async () => {
  jest.useFakeTimers({now: NOW, advanceTimers: true});
  seed = await seedAccounts();
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const pickerAnswers = (id: string) =>
  jest.spyOn(SheetManager, 'show').mockImplementation(async (_sheet, options) => {
    (options as {payload: {onSelect: (picked: string) => void}}).payload.onSelect(id); // the picker's own payload
    return undefined;
  });

const addLunch = (more: {accountId?: string; date?: string; amount?: number} = {}) =>
  createExpense(seed.userId, 'Lunch', more.amount ?? 250, '', seed.snacks, more.date ?? '2026-11-20T13:00:00', {
    accountId: more.accountId,
  });

describe('expenses: create and edit every field', () => {
  it('without an account an expense goes to the default (Cash); a picked one is kept', async () => {
    const plain = await addLunch();
    const onBank = await addLunch({accountId: seed.bank});
    expect(await getExpenseAccountId(plain)).toBe(seed.cash);
    expect(await getExpenseAccountId(onBank)).toBe(seed.bank);
  });

  it('the edit form saves title, amount, note, date, category and account (Pro)', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    const bills = await services.createCategory('Bills', seed.userId, 'receipt', '#222222', 'expense');
    await store.dispatch(fetchCategories());
    const id = await addLunch();
    const editing = await getExpenseById(id);
    if (!editing) {
      throw new Error('no expense');
    }
    pickerAnswers(seed.bank);
    const {result} = await renderHookInApp(() => useExpenseForm(editing));
    await waitFor(() => expect(result.current.account.selected?.id).toBe(seed.cash));
    await waitFor(() => expect(result.current.selectedCategories).toHaveLength(1));
    const target = result.current.categories.find(c => c.id === bills);
    if (!target) {
      throw new Error('no Bills');
    }
    await act(async () => {
      result.current.setExpenseTitle('Dinner');
      result.current.setExpenseAmount('312.75');
      result.current.setExpenseDescription('with Maa');
      result.current.setCreatedAt('2026-11-19T20:30:00');
      result.current.toggleCategorySelection(target);
    });
    await act(async () => result.current.account.pick());
    await act(async () => result.current.save());
    const saved = await getExpenseById(id);
    expect(saved).toMatchObject({
      title: 'Dinner',
      amount: 312.75,
      description: 'with Maa',
      date: '2026-11-19T20:30:00',
      categoryId: bills,
      accountId: seed.bank,
    });
  });

  it('a free edit never moves an expense off its account', async () => {
    const id = await addLunch({accountId: seed.bank});
    const editing = await getExpenseById(id);
    if (!editing) {
      throw new Error('no expense');
    }
    const {result} = await renderHookInApp(() => useExpenseForm(editing));
    await waitFor(() => expect(result.current.selectedCategories).toHaveLength(1));
    await act(async () => result.current.setExpenseAmount('260'));
    await act(async () => result.current.save());
    expect(await getExpenseAccountId(id)).toBe(seed.bank);
  });

  it('an archived account is refused for a new expense', async () => {
    const old = await createAccount(seed.userId, {
      name: 'Old wallet',
      type: 'cash',
      openingBalance: 0,
      openingDate: null,
      icon: 'wallet',
      color: '#333333',
    });
    await setAccountArchived(old, true);
    await expect(addLunch({accountId: old})).rejects.toThrow();
  });

  it('a zero, negative or non-finite amount is refused', async () => {
    await expect(addLunch({amount: 0})).rejects.toThrow();
    await expect(addLunch({amount: -5})).rejects.toThrow();
    await expect(addLunch({amount: Number.NaN})).rejects.toThrow();
  });

  it('ADD-1 the service accepts an expense paid from an investment account (A2: only money to spend or a card)', async () => {
    await expect(addLunch({accountId: seed.fund})).rejects.toThrow();
  });

  it('REC-3 the service accepts an expense rule paid from an investment account (A2)', async () => {
    await expect(
      createRule(
        seed.userId,
        {
          target: 'expense',
          title: 'Rent',
          categoryId: seed.snacks,
          accountId: seed.fund,
          toAccountId: null,
          amount: 100,
          cadence: 'monthly',
          interval: 1,
          startDate: '2026-12-01',
          endDate: null,
          remindDaysBefore: null,
        },
        '2026-11-22' as IsoDay,
      ),
    ).rejects.toThrow();
  });

  it('deleting an expense deletes its refunds with it', async () => {
    const id = await addLunch();
    await createRefund(id, {amount: 50, date: '2026-11-21', note: ''});
    await deleteExpenseById(id);
    expect(await getRefundsByExpense(id)).toEqual([]);
  });
});

describe('refunds: every bound', () => {
  it('up to the amount is allowed, one paisa over is refused, across several refunds', async () => {
    const id = await addLunch({amount: 250});
    await createRefund(id, {amount: 100.5, date: '2026-11-20', note: ''});
    await expect(createRefund(id, {amount: 149.51, date: '2026-11-21', note: ''})).rejects.toThrow('exceedsExpense');
    await createRefund(id, {amount: 149.5, date: '2026-11-21', note: ''});
  });

  it('a refund dated before its expense day is refused; the same day is allowed', async () => {
    const id = await addLunch({date: '2026-11-20T13:00:00'});
    await expect(createRefund(id, {amount: 10, date: '2026-11-19', note: ''})).rejects.toThrow('beforeExpense');
    await createRefund(id, {amount: 10, date: '2026-11-20', note: ''});
  });

  it('zero or negative refunds are refused', async () => {
    const id = await addLunch();
    await expect(createRefund(id, {amount: 0, date: '2026-11-21', note: ''})).rejects.toThrow('amountNotPositive');
    await expect(createRefund(id, {amount: -1, date: '2026-11-21', note: ''})).rejects.toThrow('amountNotPositive');
  });

  it('the expense cannot go below its refunds or after a refund day', async () => {
    const id = await addLunch({amount: 250});
    await createRefund(id, {amount: 200, date: '2026-11-21', note: ''});
    await expect(updateExpenseById(id, undefined, undefined, 199)).rejects.toThrow('expenseBelowRefunds');
    await expect(
      updateExpenseById(id, undefined, undefined, undefined, undefined, '2026-11-22T09:00:00'),
    ).rejects.toThrow('expenseAfterRefund');
    await updateExpenseById(id, undefined, undefined, 200);
  });

  it('a refund lands on the expense account unless another is named; editing it to another works', async () => {
    const id = await addLunch({accountId: seed.card});
    const refund = await createRefund(id, {amount: 20, date: '2026-11-21', note: ''});
    expect((await getRefundsByExpense(id))[0]?.accountId).toBe(seed.card);
    await updateRefund(refund, {accountId: seed.bank, amount: 25});
    expect((await getRefundsByExpense(id))[0]).toMatchObject({accountId: seed.bank, amount: 25});
    await expect(updateRefund(refund, {amount: 251})).rejects.toThrow('exceedsExpense');
  });
});

describe('money in: create and edit, categories free vs Pro', () => {
  it('the edit form saves amount, date, note and account (Pro)', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    const salary = await services.createCategory('Salary', seed.userId, 'wallet', '#00aa00', 'income');
    await store.dispatch(fetchCategories());
    const id = await createIncome(seed.userId, {categoryId: salary, amount: 50000, date: '2026-11-01', note: 'Pay'});
    const editing = await getIncomeById(id);
    if (!editing) {
      throw new Error('no income');
    }
    expect(editing.accountId).toBe(seed.cash);
    pickerAnswers(seed.bank);
    const {result} = await renderHookInApp(() => useIncomeForm(editing));
    await waitFor(() => expect(result.current.account.shown).toBe(true));
    await act(async () => {
      result.current.setAmount('51000.25');
      result.current.setPickerDate('2026-11-02T09:00:00');
      result.current.setNote('Pay, Nov');
    });
    await act(async () => result.current.account.pick());
    await act(async () => result.current.save());
    expect(await getIncomeById(id)).toMatchObject({
      amount: 51000.25,
      date: '2026-11-02',
      note: 'Pay, Nov',
      accountId: seed.bank,
    });
  });

  it('free lists one income category, Pro lists all the user made', async () => {
    await services.createCategory('Salary', seed.userId, 'wallet', '#00aa00', 'income');
    await services.createCategory('Interest', seed.userId, 'percent', '#00aa77', 'income');
    await store.dispatch(fetchCategories());
    const free = await renderHookInApp(() => useIncomeCategories());
    const freeCount = free.result.current.listed.length;
    await act(async () => setEntitlement({state: 'subscribed'}));
    const pro = await renderHookInApp(() => useIncomeCategories());
    expect(freeCount).toBe(1);
    expect(pro.result.current.listed.length).toBeGreaterThanOrEqual(2);
  });

  it('money in on the 6th with months starting on the 7th belongs to the month before', async () => {
    const salary = await services.createCategory('Salary', seed.userId, 'wallet', '#00aa00', 'income');
    await createIncome(seed.userId, {categoryId: salary, amount: 10, date: '2026-11-06', note: ''});
    await createIncome(seed.userId, {categoryId: salary, amount: 20, date: '2026-11-07', note: ''});
    const oct = await getIncomesByMonth(seed.userId, periodFor('2026-10', 7));
    const nov = await getIncomesByMonth(seed.userId, periodFor('2026-11', 7));
    expect(oct.map(i => i.amount)).toEqual([10]);
    expect(nov.map(i => i.amount)).toEqual([20]);
  });
});

describe('month periods and month-start day', () => {
  it('a month starting on the 7th runs 7th to 6th; the 6th 23:59 and the 7th 00:00 fall on each side', async () => {
    expect(periodFor('2026-11', 7)).toEqual({start: '2026-11-07', next: '2026-12-07'});
    expect(periodKeyOf('2026-11-06T23:59:00', 7)).toBe('2026-10');
    expect(periodKeyOf('2026-11-07T00:00:00', 7)).toBe('2026-11');
    expect(periodKeyOf('2027-01-03', 7)).toBe('2026-12');
    await addLunch({date: '2026-11-06T23:59:00'});
    await addLunch({date: '2026-11-07T00:00:00'});
    const nov = await getAllExpensesByMonth(seed.userId, periodFor('2026-11', 7));
    expect(nov.map(e => e.date)).toEqual(['2026-11-07T00:00:00']);
  });

  it('a month starting on the 28th around February has the right number of days', () => {
    expect(daysIn(periodFor('2027-02', 28))).toBe(28);
    expect(daysIn(periodFor('2028-02', 28))).toBe(29);
    expect(lastDayOf(periodFor('2026-12', 28))).toBe('2027-01-27');
    expect(periodFor('2026-12', 1)).toEqual({start: '2026-12-01', next: '2027-01-01'});
  });
});

describe('budget and daily allowance', () => {
  it('30k over 30 days: 1,000 a day; after 10k by day 3, (30k-10k)/28', () => {
    expect(
      computeDailyAllowance({
        monthlyBudget: 30000,
        spentBeforeToday: 0,
        dayOfMonth: 1,
        daysInMonth: 30,
        isCurrentMonth: true,
      }).allowance,
    ).toBe(1000);
    expect(
      computeDailyAllowance({
        monthlyBudget: 30000,
        spentBeforeToday: 10000,
        dayOfMonth: 3,
        daysInMonth: 30,
        isCurrentMonth: true,
      }).allowance,
    ).toBeCloseTo(20000 / 28, 6);
  });

  it('bills still due come off before the money is spread; left never goes below zero', () => {
    const status = budgetStatus({
      budget: 30000,
      spent: 10000,
      spentToday: 500,
      dayOfMonth: 22,
      daysInMonth: 30,
      isCurrentMonth: true,
      billsStillDue: 5000,
    });
    expect(status.left).toBe(20000);
    expect(status.free).toBe(15000);
    expect(status.dailyBudget).toBeCloseTo((30000 - 9500 - 5000) / 9, 6);
    expect(status.dailyLeft).toBeCloseTo(status.dailyBudget - 500, 2);
    const over = budgetStatus({
      budget: 1000,
      spent: 1500,
      spentToday: 0,
      dayOfMonth: 22,
      daysInMonth: 30,
      isCurrentMonth: true,
    });
    expect(over).toMatchObject({exceeded: true, left: 0, over: 500, dailyBudget: 0, free: 0});
  });

  it('a refund today larger than today spending is spread over the days left, not shown as room today', () => {
    const status = budgetStatus({
      budget: 30000,
      spent: 9000,
      spentToday: -1000,
      dayOfMonth: 21,
      daysInMonth: 30,
      isCurrentMonth: true,
    });
    expect(status.dailyLeft).toBe(status.dailyBudget);
    expect(status.dailyBudget).toBeCloseTo(21000 / 10, 6);
  });

  it('a past month shows the plain average and no bills', () => {
    const status = budgetStatus({
      budget: 31000,
      spent: 0,
      spentToday: 0,
      dayOfMonth: 1,
      daysInMonth: 31,
      isCurrentMonth: false,
      billsStillDue: 9999,
    });
    expect(status).toMatchObject({dailyBudget: 1000, billsStillDue: 0});
  });
});
