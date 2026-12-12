/**
 * Money in on Home's list (round three, the thesis): every flow of the month
 * is on Home. A money-in row sits in its day, in green with a plus, opens on
 * a tap, and is never added to the day's spent figure. A day of money in
 * alone shows what came in.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {TransactionList} from '../../../../../src/features/spending/components/TransactionList';
import type {ExpenseWithCategory, IncomeData} from '../../../../../src/domain/types';
import type {IncomeListInput} from '../../../../../src/features/spending/listRows';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
// The swipe gesture is not what this suite is about: an expense row draws its card alone.
// A tap on a row reaches the swipe row's onPress, as it does on a device (money in swipes too, B6).
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {Pressable} = require('react-native');
  return {
    SwipeableRow: ({children, onPress}: {children: React.ReactNode; onPress?: () => void}) => (
      <Pressable onPress={onPress}>{children}</Pressable>
    ),
  };
});
const mockOpenIncome = jest.fn().mockResolvedValue(undefined);
jest.mock('../../../../../src/ui/hooks/useOpenEntry', () => ({
  useOpenEntry: () => ({openExpense: jest.fn(), openIncome: mockOpenIncome, showsRepeat: false}),
}));

const food = {id: 'c1', name: 'Food', icon: 'pizza', color: '#112233'};
const salaryCategory = {id: 'i1', name: 'Salary', icon: 'coins', color: '#224466'};
const lunch: ExpenseWithCategory = {
  id: 'e1',
  title: 'Lunch',
  amount: 120,
  description: '',
  categoryId: 'c1',
  userId: 'u1',
  date: '2026-11-03T13:00:00',
  category: food,
};
// No currency is set in this harness, so amounts are drawn as bare figures.
const income = (id: string, date: string, amount: number, note: string): IncomeListInput => ({
  income: {
    id,
    userId: 'u1',
    categoryId: 'i1',
    accountId: 'a1',
    amount,
    date,
    note,
    createdAt: 0,
    updatedAt: 0,
  } as IncomeData, // the IsoDay brand: these literals are valid days
  category: salaryCategory,
});

beforeEach(() => {
  mockOpenIncome.mockClear();
  setMockTranslations({
    'money.inAmount': '+{{amount}}',
    'refund.back': '{{amount}} back',
    'home.dayIn': 'in {{amount}}',
    'home.dayA11y': '{{day}}, spent {{spent}}, money in {{received}}',
  });
});
afterEach(() => setMockTranslations({}));

it('draws money in in its day, green with a plus, and leaves the day’s spent figure alone', async () => {
  await renderInApp(
    <TransactionList
      allExpenses={[lunch]}
      incomes={[income('in1', '2026-11-03', 50_000, 'November pay')]}
      targetMonth="2026-11"
    />,
  );
  expect(screen.getByText('November pay')).toBeTruthy();
  expect(screen.getByText('+50,000')).toBeTruthy();
  // The day's header is what was spent, with what came in beside it (board a-home):
  // 120, not 120 + 50,000 and not 50,000 − 120.
  expect(screen.getByText('120 · in 50,000')).toBeTruthy();
  expect(screen.getAllByText('120')).toHaveLength(1); // Lunch's own row
  expect(screen.queryByText('50,120')).toBeNull();
  expect(screen.queryByText('49,880')).toBeNull();
});

/** H16 (design audit 2026-12): "120 · in 50,000" was read as it is drawn; it is said in words. */
it('a day with spending and money in is said as "spent …, money in …"', async () => {
  await renderInApp(
    <TransactionList
      allExpenses={[lunch]}
      incomes={[income('in1', '2026-11-03', 50_000, 'November pay')]}
      targetMonth="2026-11"
    />,
  );
  const header = screen.getByRole('header', {name: /spent 120, money in 50,000$/});
  expect(header.props['accessibilityLabel']).toMatch(/^.+, spent 120, money in 50,000$/);
});

it('a day of money in alone shows what came in as its header', async () => {
  await renderInApp(
    <TransactionList allExpenses={[]} incomes={[income('in1', '2026-11-01', 5_000, '')]} targetMonth="2026-11" />,
  );
  // Titled by its category when it has no note; the header and the row both say +5,000.
  expect(screen.getByText('Salary')).toBeTruthy();
  expect(screen.getAllByText('+5,000')).toHaveLength(2);
});

it('a tap opens the money in, through the rule question when a rule made it', async () => {
  await renderInApp(
    <TransactionList allExpenses={[]} incomes={[income('in1', '2026-11-01', 5_000, 'Pay')]} targetMonth="2026-11" />,
  );
  await fireEvent.press(screen.getByTestId('income-row-in1'));
  expect(mockOpenIncome).toHaveBeenCalledWith({id: 'in1', recurringId: undefined});
});

it('with account names (Pro), each row says its category and then its account; without, the category alone', async () => {
  const names = new Map([
    ['a1', 'SBI'],
    ['b1', 'BOB'],
  ]);
  const view = await renderInApp(
    <TransactionList
      allExpenses={[{...lunch, accountId: 'b1'}]}
      incomes={[income('in1', '2026-11-03', 2, 'Refund')]}
      targetMonth="2026-11"
      accountNames={names}
    />,
  );
  expect(screen.getByText('defaultCategories.food · BOB')).toBeTruthy(); // a seeded name, translated
  expect(screen.getByText('money.received · Salary · SBI')).toBeTruthy();
  await view.rerender(
    <TransactionList
      allExpenses={[{...lunch, accountId: 'b1'}]}
      incomes={[income('in1', '2026-11-03', 2, 'Refund')]}
      targetMonth="2026-11"
    />,
  );
  expect(screen.getByText('defaultCategories.food')).toBeTruthy();
  expect(screen.getByText('money.received · Salary')).toBeTruthy();
});
