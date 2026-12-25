/**
 * S-008 (run 2026-12-25, REP-039; ruling A1): the after-line of "Got money
 * back" names the balance the save will leave. A refund a count holds (a
 * check dated after its day, or a check of its day it was not made after)
 * leaves the balance as it is, as Move money's "After this" does (F114).
 * Checked against the balance read after the save. Real LokiJS database.
 */
import {act, waitFor} from '@testing-library/react-native';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import * as netWorthService from '../../../../../src/data/services/netWorthService';
import {getAccountBalance} from '../../../../../src/data/services/netWorthService';
import {getExpenseById} from '../../../../../src/data/services/expenseService';
import {createRefund} from '../../../../../src/data/services/refundService';
import {clearErrorLog, getErrorLog} from '../../../../../src/platform/errorLog';
import {balanceAfterRefund, useRefundForm} from '../../../../../src/features/spending/hooks/useRefundForm';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import type {ExpenseWithCategory} from '../../../../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

const tick = () => new Promise(resolve => setTimeout(resolve, 5));

let seed: AccountsSeed;
const today = todayIsoDay();
const yesterday = shiftIsoDay(today, -1);
const earlier = shiftIsoDay(today, -3);

/** A 200 expense three days ago on `accountId`, then the account checked today at `checked`. */
const expenseThenCheck = async (accountId: string, checked: number): Promise<ExpenseWithCategory> => {
  const id = await services.createExpense(seed.userId, 'Jul item', 200, '', seed.snacks, `${earlier}T10:00:00`, {
    accountId,
  });
  await acceptCheckpoint(seed.userId, {accountId, balance: checked, date: today, note: ''});
  await tick();
  const expense = await getExpenseById(id);
  if (!expense) {
    throw new Error('the seeded expense is missing');
  }
  return expense;
};

beforeEach(async () => {
  seed = await seedAccounts(); // bank 5,000; card owing 1,500
  await act(async () => setEntitlement({state: 'subscribed'}));
});
afterEach(async () => {
  jest.restoreAllMocks();
  await act(async () => resetEntitlement());
});

const balanceOf = async (accountId: string) => (await getAccountBalance(seed.userId, accountId, today)).balance;

const openForm = async (expense: ExpenseWithCategory, accountId: string, refundId?: string) => {
  const hook = await renderHookInApp(() => useRefundForm(expense, refundId));
  await waitFor(() => expect(hook.result.current.loaded).toBe(true));
  await waitFor(() => expect(hook.result.current.account.selected?.id).toBe(accountId));
  return hook;
};

it("promises the checked balance unchanged for a refund dated before the account's balance day", async () => {
  const expense = await expenseThenCheck(seed.bank, 5000);
  const {result} = await openForm(expense, seed.bank);
  await act(async () => result.current.setDate(`${yesterday}T09:00:00`));
  await act(async () => result.current.setAmount('50'));
  await waitFor(() => expect(result.current.balanceAfter).not.toBeNull());
  expect(result.current.balanceAfter).toBe(5000);
  await act(async () => result.current.save());
  expect(await balanceOf(seed.bank)).toBe(5000);
});

it("a refund made after today's check adds to the balance, as the save does", async () => {
  const expense = await expenseThenCheck(seed.bank, 5000);
  const {result} = await openForm(expense, seed.bank);
  await act(async () => result.current.setAmount('50'));
  await waitFor(() => expect(result.current.balanceAfter).not.toBeNull());
  expect(result.current.balanceAfter).toBe(5050);
  await act(async () => result.current.save());
  expect(await balanceOf(seed.bank)).toBe(5050);
});

it('a card: what is owed stays as checked for a refund dated before its balance day', async () => {
  const expense = await expenseThenCheck(seed.card, -1500);
  const {result} = await openForm(expense, seed.card);
  await act(async () => result.current.setDate(`${yesterday}T09:00:00`));
  await act(async () => result.current.setAmount('50'));
  await waitFor(() => expect(result.current.balanceAfter).not.toBeNull());
  expect(result.current.balanceAfter).toBe(-1500);
  await act(async () => result.current.save());
  expect(await balanceOf(seed.card)).toBe(-1500);
});

it('editing a refund a check holds: the balance never had it, and keeps not having it', async () => {
  const id = await services.createExpense(seed.userId, 'Jul item', 200, '', seed.snacks, `${earlier}T10:00:00`, {
    accountId: seed.bank,
  });
  const refundId = await createRefund(id, {amount: 50, date: `${yesterday}T09:00:00`, note: ''});
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: today, note: ''});
  await tick();
  const expense = await getExpenseById(id);
  if (!expense) {
    throw new Error('the seeded expense is missing');
  }
  const {result} = await openForm(expense, seed.bank, refundId);
  await act(async () => result.current.setAmount('80'));
  await waitFor(() => expect(result.current.balanceAfter).not.toBeNull());
  expect(result.current.balanceAfter).toBe(5000);
  await act(async () => result.current.save());
  expect(await balanceOf(seed.bank)).toBe(5000);
});

it('editing a refund that counts, moved to a day the check holds: the balance loses it', async () => {
  const expense = await expenseThenCheck(seed.bank, 5000);
  const refundId = await createRefund(expense.id, {amount: 50, date: `${today}T23:59:00`, note: ''});
  expect(await balanceOf(seed.bank)).toBe(5050);
  const {result} = await openForm(expense, seed.bank, refundId);
  await act(async () => result.current.setDate(`${yesterday}T09:00:00`));
  await waitFor(() => expect(result.current.balanceAfter).toBe(5000));
  await act(async () => result.current.save());
  expect(await balanceOf(seed.bank)).toBe(5000);
});

it('has no after-balance while it cannot tell whether a count holds the refund, and logs why', async () => {
  clearErrorLog();
  const expense = await expenseThenCheck(seed.bank, 5000);
  jest.spyOn(netWorthService, 'countsInBalance').mockRejectedValue(new Error('balance read failed'));
  const {result} = await openForm(expense, seed.bank);
  await act(async () => result.current.setAmount('50'));
  await act(async () => tick());
  expect(result.current.balanceAfter).toBeNull();
  expect(getErrorLog().some(entry => entry.message.includes('balance read failed'))).toBe(true);
});

describe('balanceAfterRefund', () => {
  it('a new refund that counts adds to the balance', () => {
    expect(balanceAfterRefund(5000, 50, true, null)).toBe(5050);
  });
  it('a refund a count holds leaves the balance as it is', () => {
    expect(balanceAfterRefund(5000, 50, false, null)).toBe(5000);
  });
  it('an edit: the refund already in the balance is taken out first', () => {
    expect(balanceAfterRefund(5050, 80, true, {amount: 50, counts: true})).toBe(5080);
  });
  it('an edit of a refund a count held: nothing to take out', () => {
    expect(balanceAfterRefund(5000, 80, true, {amount: 50, counts: false})).toBe(5080);
  });
  it('money units: no float drift', () => {
    expect(balanceAfterRefund(0.3, 0.1, true, {amount: 0.2, counts: true})).toBe(0.2);
  });
});
