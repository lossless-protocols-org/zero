/**
 * Repeat on the add form (canvas 2026-11-21, boards a-add, a-add-repeat): a
 * quiet "Repeat  Never" line with Pro, nothing without. Choosing Month and
 * adding saves a recurring rule from the entry's day, and the entry itself is
 * the rule's first occurrence (made by the recurring service, linked to the
 * rule), never a second copy. Real LokiJS database, real form.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {ExpenseEntry} from '../../../../../src/features/spending/components/ExpenseEntry';
import {getRules} from '../../../../../src/data/services/recurringService';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {periodFor, periodKeyOf} from '../../../../../src/domain/period';
import {occurrence} from '../../../../../src/domain/recurrence';
import {todayIsoDay} from '../../../../../src/domain/dates';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/pro/producers', () => ({rerunProducers: jest.fn(async () => undefined)}));

let userId = '';

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await services.createCategory('Subscriptions', userId, 'tv', '#111111', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
});
afterEach(async () => {
  await act(async () => resetEntitlement());
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

const fillNetflix = async () => {
  await fireEvent.changeText(screen.getByPlaceholderText('transaction.titlePlaceholder'), 'Netflix');
  await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '199');
  await fireEvent.press(screen.getByText('Subscriptions'));
};

it('without Pro there is no Repeat line; the description field is there when adding (M14a, as in 2.8)', async () => {
  await renderInApp(<ExpenseEntry />);
  await settle();
  expect(screen.queryByTestId('repeat-line')).toBeNull();
  expect(screen.getByPlaceholderText('transaction.descriptionPlaceholder')).toBeTruthy();
});

it('with Pro, Repeat is a quiet line that opens Never | Week | Month | Year and says what it means', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  await renderInApp(<ExpenseEntry />);
  await settle();
  expect(screen.getByTestId('repeat-line')).toHaveTextContent(/transaction\.repeatNever/);
  await fireEvent.press(screen.getByTestId('repeat-line'));
  for (const label of [
    'transaction.repeatNever',
    'transaction.repeatWeek',
    'transaction.repeatMonth',
    'transaction.repeatYear',
  ]) {
    expect(screen.getByRole('radio', {name: label})).toBeTruthy();
  }
  // Never: nothing to explain yet.
  expect(screen.queryByTestId('repeat-ends')).toBeNull();
  await fireEvent.press(screen.getByRole('radio', {name: 'transaction.repeatMonth'}));
  // F18: the next day is a line of its own, and Ends a row reading "Never ›".
  expect(screen.getByText(/^transaction\.repeatNext/)).toBeTruthy();
  expect(screen.getByTestId('repeat-ends')).toHaveProp(
    'accessibilityLabel',
    'transaction.endsLabel, transaction.endsNever',
  );
});

it('adding with Month saves a rule from today, and the entry is its first occurrence', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  await renderInApp(<ExpenseEntry />);
  await settle();
  await fillNetflix();
  await fireEvent.press(screen.getByTestId('repeat-line'));
  await fireEvent.press(screen.getByRole('radio', {name: 'transaction.repeatMonth'}));
  // D-G (P5-F1): the pinned button reads "Add ₹X" once an amount is typed.
  await fireEvent.press(screen.getByText('transaction.addAmount'));
  await settle();

  const [rule, ...otherRules] = await getRules(userId);
  expect(otherRules).toEqual([]);
  const today = todayIsoDay();
  expect(rule).toMatchObject({target: 'expense', title: 'Netflix', amount: 199, cadence: 'monthly', startDate: today});
  expect(rule?.nextRun).toBe(occurrence({cadence: 'monthly', interval: 1, startDate: today, endDate: null}, 1));

  const expenses = await services.getAllExpensesByMonth(userId, periodFor(periodKeyOf(new Date())));
  expect(expenses).toHaveLength(1);
  expect(expenses[0]).toMatchObject({title: 'Netflix', amount: 199, recurringId: rule?.id});
});

it('M14a: with Repeat on the description field steps aside (a rule keeps no description), and comes back', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  await renderInApp(<ExpenseEntry />);
  await settle();
  expect(screen.getByPlaceholderText('transaction.descriptionPlaceholder')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('repeat-line'));
  await fireEvent.press(screen.getByRole('radio', {name: 'transaction.repeatMonth'}));
  expect(screen.queryByPlaceholderText('transaction.descriptionPlaceholder')).toBeNull();
  await fireEvent.press(screen.getByRole('radio', {name: 'transaction.repeatNever'}));
  expect(screen.getByPlaceholderText('transaction.descriptionPlaceholder')).toBeTruthy();
});
