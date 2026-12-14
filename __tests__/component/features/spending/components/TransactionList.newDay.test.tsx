/**
 * A-22 (device pass 2026-12-13): back on a new day, Home still called
 * yesterday "Today". The day headers' words ("Today", "Yesterday", a weekday)
 * depend on today as well as on the rows, so the list redraws them when the
 * day changes (useToday: midnight, or a return from the background), even
 * when no row has changed.
 */
import React from 'react';
import {act, screen} from '@testing-library/react-native';
import {TransactionList} from '../../../../../src/features/spending/components/TransactionList';
import type {ExpenseWithCategory} from '../../../../../src/domain/types';
import {setCalendarLabels} from '../../../../../src/platform/dateFormat';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => ({
  SwipeableRow: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('../../../../../src/ui/hooks/useOpenEntry', () => ({
  useOpenEntry: () => ({openExpense: jest.fn(), openIncome: jest.fn(), showsRepeat: false}),
}));

const late: ExpenseWithCategory = {
  id: 'e1',
  title: 'Late one',
  amount: 111,
  description: '',
  categoryId: 'c1',
  userId: 'u1',
  date: '2026-11-30T23:30:00',
  category: {id: 'c1', name: 'Food', icon: 'pizza', color: '#112233'},
};

beforeEach(() => {
  jest.useFakeTimers({now: new Date(2026, 10, 30, 23, 59, 0), advanceTimers: true});
  setMockTranslations({'home.daySpentA11y': '{{day}}, spent {{spent}}'});
  setCalendarLabels({today: 'Today', tomorrow: 'Tomorrow', yesterday: 'Yesterday'});
});
afterEach(() => {
  setMockTranslations({});
  setCalendarLabels({today: '', tomorrow: '', yesterday: ''});
  jest.useRealTimers();
});

it('names the day Yesterday once midnight passes, with the same rows', async () => {
  await renderInApp(<TransactionList allExpenses={[late]} refunds={[]} incomes={[]} targetMonth="2026-11" />);
  expect(screen.getByRole('header', {name: 'Today, spent 111'})).toBeTruthy();
  await act(async () => {
    jest.advanceTimersByTime(2 * 60_000);
  });
  expect(screen.getByRole('header', {name: 'Yesterday, spent 111'})).toBeTruthy();
});
