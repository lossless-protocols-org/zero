/**
 * A spending list's day headers (fix run F1):
 * - F108 (I-111): every day header is one screen-reader stop that says what
 *   the day did ("Tuesday, spent ₹120"), not a title and a bare figure as
 *   two stops; a day of money in alone and a day of money back say so too;
 * - F85 (owner ruling C25), the list's part: a header opens its day through
 *   `onDayPress`, and keeps the same single spoken label as a button.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {TransactionList} from '../../../../../src/features/spending/components/TransactionList';
import type {ExpenseWithCategory, IncomeData, RefundListRow} from '../../../../../src/domain/types';
import {formatCalendar} from '../../../../../src/platform/dateFormat';
import {listSortPreference} from '../../../../../src/features/spending/listSort';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => ({
  SwipeableRow: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('../../../../../src/ui/hooks/useOpenEntry', () => ({
  useOpenEntry: () => ({openExpense: jest.fn(), openIncome: jest.fn(), showsRepeat: false}),
}));

const food = {id: 'c1', name: 'Food', icon: 'pizza', color: '#112233'};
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
// A refund of an expense from another month, alone on its day: the day is money back.
const back: RefundListRow = {
  id: 'r1',
  expenseId: 'old',
  amount: 40,
  date: '2026-11-05T09:00:00',
  note: '',
  title: 'Shoes',
  categoryId: 'c1',
};
const pay = {
  income: {
    id: 'in1',
    userId: 'u1',
    categoryId: 'i1',
    accountId: 'a1',
    amount: 500,
    date: '2026-11-07',
    note: 'Pay',
    createdAt: 0,
    updatedAt: 0,
  } as IncomeData, // the IsoDay brand: this literal is a valid day
};

beforeEach(() =>
  setMockTranslations({
    'refund.back': '{{amount}} back',
    'money.inAmount': '+{{amount}}',
    'home.daySpentA11y': '{{day}}, spent {{spent}}',
    'home.dayInA11y': '{{day}}, money in {{received}}',
    'home.dayBackA11y': '{{day}}, {{back}}',
  }),
);
afterEach(() => setMockTranslations({}));

const show = (onDayPress?: (date: string) => void, sortable = false) =>
  renderInApp(
    <TransactionList
      allExpenses={[lunch]}
      refunds={[back]}
      incomes={[pay]}
      targetMonth="2026-11"
      onDayPress={onDayPress}
      sortable={sortable}
    />,
  );

it('reads every day header as one stop that says spent', async () => {
  await show();
  // One accessible element: its words are said once, as one stop (the title and figure inside it are not stops).
  expect(screen.getByRole('header', {name: `${formatCalendar('2026-11-03')}, spent 120`})).toHaveProp(
    'accessible',
    true,
  );
  expect(screen.getByRole('header', {name: `${formatCalendar('2026-11-05')}, 40 back`})).toBeTruthy();
  expect(screen.getByRole('header', {name: `${formatCalendar('2026-11-07')}, money in 500`})).toBeTruthy();
});

it('opens the day a header names, as one button with the same words', async () => {
  const onDayPress = jest.fn();
  await show(onDayPress);
  await fireEvent.press(screen.getByRole('button', {name: `${formatCalendar('2026-11-03')}, spent 120`}));
  expect(onDayPress).toHaveBeenCalledWith('2026-11-03');
});

it('a category-sort header is not a day, so it opens nothing (NOTICED, S5a)', async () => {
  listSortPreference.set('category');
  try {
    await show(jest.fn(), true);
    // The headers are now categories; none of them is a button that would hand onDayPress a non-date.
    const dayButtons = screen
      .queryAllByRole('button')
      .filter(b => /, spent |, money in |, .* back/.test(String(b.props['accessibilityLabel'])));
    expect(dayButtons).toHaveLength(0);
    expect(screen.queryAllByRole('header').length).toBeGreaterThan(0);
  } finally {
    listSortPreference.set('date');
  }
});
