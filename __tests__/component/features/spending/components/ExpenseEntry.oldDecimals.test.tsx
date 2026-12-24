/**
 * Audit 2026-12-24 B191 (STG-108): after a change to a currency without decimals, an old amount
 * such as 120.50 cannot be saved again (it is never rounded silently). The edit form says why
 * the moment it opens, before the amount field is touched: "Update" is never off without a reason.
 * Real LokiJS database, real form.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {ExpenseEntry} from '../../../../../src/features/spending/components/ExpenseEntry';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {periodFor, periodKeyOf} from '../../../../../src/domain/period';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

it('an old amount with decimals in a currency without them: the reason is shown as the form opens', async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  const userId = await services.createUser('Yui', '');
  await services.createCurrency('JPY', '¥', 'Japanese Yen', userId);
  const food = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
  // Saved as 120.50 while the currency was the rupee.
  await services.createExpense(userId, 'Lunch', 120.5, '', food, `${periodKeyOf(new Date())}-01T12:00:00`);
  const [editing] = await services.getAllExpensesByMonth(userId, periodFor(periodKeyOf(new Date())));
  if (!editing) {
    throw new Error('the seeded expense is missing');
  }
  await renderInApp(<ExpenseEntry editing={editing} />);
  await settle();
  // Nothing touched yet: the amount field already says why it cannot be saved.
  expect(screen.getByText('validation.amountDecimals')).toBeTruthy();
  await fireEvent.changeText(screen.getByDisplayValue('Lunch'), 'Dinner');
  expect(screen.getByText('validation.amountDecimals')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'common.update'})).toBeDisabled();
});
