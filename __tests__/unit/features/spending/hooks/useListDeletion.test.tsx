/**
 * A spending list's swipe-delete names and hides what it deletes (fix run F1):
 * - F48 (A-089, I-019; owner ruling C13): a refund is named by what came back
 *   and on what, "Deleted ₹50 back on 'Lunch'", not as its expense;
 * - F74 (I-074; ruling B6) with C11: money in on Home deletes by swipe like a
 *   spent row, named by its category when it has no note;
 * - F80 (A-053, A-090, B06; ruling A6): an expense waiting on the strip takes
 *   its refunds and its day's figure with it.
 * Through TransactionList, the hook's one user. Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen, waitFor, within} from '@testing-library/react-native';
import {TransactionList} from '../../../../../src/features/spending/components/TransactionList';
import {getExpenseById} from '../../../../../src/data/services/expenseService';
import {createRefund} from '../../../../../src/data/services/refundService';
import {getIncomeById} from '../../../../../src/data/services/incomeService';
import type {IncomeData, RefundListRow} from '../../../../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
// The gesture is not under test: a row is its content and a Delete button named after it.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {Pressable, Text, View} = require('react-native');
  return {
    SwipeableRow: (props: {children: React.ReactNode; onDelete?: () => void; rowKey?: string}) => (
      <View testID={`swipe-${props.rowKey ?? ''}`}>
        {props.children}
        <Pressable accessibilityRole="button" onPress={props.onDelete}>
          <Text>swipe delete</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock('../../../../../src/ui/hooks/useOpenEntry', () => ({
  useOpenEntry: () => ({openExpense: jest.fn(), openIncome: jest.fn(), showsRepeat: false}),
}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  setMockTranslations({
    'transaction.deleted': "Deleted '{{title}}' {{amount}}",
    'transaction.refundDeleted': "Deleted {{amount}} back on '{{title}}'",
    'refund.back': '{{amount}} back',
  });
});
afterEach(() => {
  setMockTranslations({});
  jest.useRealTimers();
});

const lunchWithRefund = async () => {
  const id = await services.createExpense(seed.userId, 'Lunch', 300, '', seed.snacks, '2026-11-12T10:00:00');
  const lunch = await getExpenseById(id);
  if (!lunch) {
    throw new Error('seed: Lunch was not written');
  }
  const backId = await createRefund(id, {amount: 50, date: '2026-11-14T09:00:00', note: ''});
  const back: RefundListRow = {
    id: backId,
    expenseId: id,
    amount: 50,
    date: '2026-11-14T09:00:00',
    note: '',
    title: 'Lunch',
    categoryId: seed.snacks,
  };
  return {lunch, back};
};

const swipeDeleteIn = async (rowKey: string) => {
  await fireEvent.press(within(screen.getByTestId(`swipe-${rowKey}`)).getByText('swipe delete'));
  await act(() => new Promise<void>(resolve => setImmediate(resolve))); // the link look-up
};

it('says a refund was deleted, not the entry it belongs to', async () => {
  const {lunch, back} = await lunchWithRefund();
  await renderInApp(
    <TransactionList
      allExpenses={[lunch]}
      refunds={[back]}
      refundedByExpense={{[lunch.id]: 50}}
      targetMonth="2026-11"
    />,
  );
  await swipeDeleteIn(back.id);
  expect(screen.getByText("Deleted ₹50 back on 'Lunch'")).toBeTruthy();
});

it('hides an expense’s refunds with it while its delete waits, and its days’ figures with them', async () => {
  const {lunch, back} = await lunchWithRefund();
  await renderInApp(
    <TransactionList
      allExpenses={[lunch]}
      refunds={[back]}
      refundedByExpense={{[lunch.id]: 50}}
      targetMonth="2026-11"
    />,
  );
  expect(screen.getAllByText('₹50 back').length).toBeGreaterThan(0); // the refund's day header and row
  await swipeDeleteIn(lunch.id);
  expect(screen.getByText("Deleted 'Lunch' ₹300")).toBeTruthy();
  expect(screen.queryByTestId(`swipe-${back.id}`)).toBeNull();
  expect(screen.queryAllByText('₹50 back')).toEqual([]);
});

it('deletes money in on a swipe behind the undo strip, named by its category when it has no note', async () => {
  jest.useFakeTimers({advanceTimers: true});
  const salary = await services.createCategory('Salary', seed.userId, 'coins', '#224466', 'income');
  const incomeId = await services.createIncome(seed.userId, {
    categoryId: salary,
    amount: 1000,
    date: '2026-11-03',
    note: '',
  });
  const income = await getIncomeById(incomeId);
  if (!income) {
    throw new Error('seed: money in was not written');
  }
  await renderInApp(
    <TransactionList
      allExpenses={[]}
      incomes={[
        {income: income as IncomeData, category: {id: salary, name: 'Salary', icon: 'coins', color: '#224466'}},
      ]}
      targetMonth="2026-11"
    />,
  );
  await swipeDeleteIn(incomeId);
  expect(screen.getByText("Deleted 'Salary' ₹1,000")).toBeTruthy();
  expect(screen.queryByTestId(`income-row-${incomeId}`)).toBeNull();
  await act(async () => {
    jest.advanceTimersByTime(8000);
  });
  await waitFor(async () => expect(await getIncomeById(incomeId)).toBeNull());
});
