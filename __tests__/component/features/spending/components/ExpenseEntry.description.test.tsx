/**
 * M14a (owner, 29 Nov 2026): the description field is back on the add form,
 * as in 2.8: optional, capped at 50 (validationSchema), saved with the
 * expense, shown again on edit, and carried in the backup. It is never a
 * required step: Add works without it. Real LokiJS database, real form.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {ExpenseEntry} from '../../../../../src/features/spending/components/ExpenseEntry';
import {getAllData} from '../../../../../src/data/services/getService';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {periodFor, periodKeyOf} from '../../../../../src/domain/period';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

let userId = '';

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await services.createCategory('Tiffin', userId, 'pizza', '#111111', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const thisMonth = () => services.getAllExpensesByMonth(userId, periodFor(periodKeyOf(new Date())));

const fillLunch = async () => {
  await fireEvent.changeText(screen.getByPlaceholderText('transaction.titlePlaceholder'), 'Lunch');
  await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '250');
  await fireEvent.press(screen.getByText('Tiffin'));
};

it('adding: the description is offered, saved with the expense and kept in the backup', async () => {
  await renderInApp(<ExpenseEntry />);
  await settle();
  await fillLunch();
  await fireEvent.changeText(screen.getByPlaceholderText('transaction.descriptionPlaceholder'), 'with Asha');
  // D-G (P5-F1): the pinned button reads "Add ₹X" once an amount is typed.
  await fireEvent.press(screen.getByText('transaction.addAmount'));
  await settle();
  const [expense, ...others] = await thisMonth();
  expect(others).toEqual([]);
  expect(expense).toMatchObject({title: 'Lunch', amount: 250, description: 'with Asha'});
  const backup = await getAllData();
  expect(backup?.expenses.map(e => e.description)).toEqual(['with Asha']);
});

it('adding: the description is optional', async () => {
  await renderInApp(<ExpenseEntry />);
  await settle();
  await fillLunch();
  await fireEvent.press(screen.getByText('transaction.addAmount'));
  await settle();
  expect((await thisMonth()).map(e => [e.title, e.description])).toEqual([['Lunch', '']]);
});

it('adding: a description over 50 characters blocks Add, as in 2.8', async () => {
  await renderInApp(<ExpenseEntry />);
  await settle();
  await fillLunch();
  await fireEvent.changeText(screen.getByPlaceholderText('transaction.descriptionPlaceholder'), 'x'.repeat(51));
  await fireEvent.press(screen.getByText('transaction.addAmount'));
  await settle();
  expect(await thisMonth()).toEqual([]);
});

it('editing: an expense without a description can be given one', async () => {
  const [food] = await services.getAllCategoriesByUserId(userId, 'expense');
  await services.createExpense(userId, 'Lunch', 250, '', food?.id ?? '', `${periodKeyOf(new Date())}-01T12:00:00`);
  const [editing] = await thisMonth();
  if (!editing) {
    throw new Error('the seeded expense is missing');
  }
  await renderInApp(<ExpenseEntry editing={editing} />);
  await settle();
  await fireEvent.changeText(screen.getByPlaceholderText('transaction.descriptionPlaceholder'), 'office');
  await fireEvent.press(screen.getByText('common.update'));
  await settle();
  expect((await thisMonth()).map(e => e.description)).toEqual(['office']);
});

// ADD-025 (manual 2026-12): a too-long title said "Title (optional) can be up to 25 characters.";
// the error names the field by its plain name.
it('a too-long title is named "Title" in its error, not by its "(optional)" label', async () => {
  await renderInApp(<ExpenseEntry />);
  await settle();
  await fireEvent.changeText(screen.getByPlaceholderText('transaction.titlePlaceholder'), 'x'.repeat(26));
  expect(screen.getByText(/can be up to 25 characters/).props['children']).toMatch(/^Title can be up to 25/);
  expect(screen.queryByText(/transaction\.titleOptionalLabel can be/)).toBeNull();
});
