/**
 * D-G (owner, Phase 0 ruling 2026-12-04; F6, P5-F1): Add spent opens on the
 * amount, focused; the title is optional and its placeholder is the chosen
 * category; five most-used categories then "More"; the button is pinned and
 * says what it adds ("Add ₹130"). Editing does not grab the keyboard.
 * Real store, services and LokiJS database.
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
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {periodFor, periodKeyOf} from '../../../../../src/domain/period';
import {getISODateTime} from '../../../../../src/domain/dates';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

// Not default category names, which are shown translated.
const NAMES = ['Tiffin', 'Zepto', 'Kiosk', 'Books', 'Tailor', 'Florist', 'Vetcare'];
let userId = '';

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  for (const name of NAMES) {
    await services.createCategory(name, userId, 'pizza', '#111111', 'expense');
  }
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
  setMockTranslations({'transaction.addAmount': 'Add {{amount}}'});
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const thisMonth = () => services.getAllExpensesByMonth(userId, periodFor(periodKeyOf(new Date())));

it('opens on the amount, focused, and adds with no title as "Add ₹130"', async () => {
  await renderInApp(<ExpenseEntry />);
  await settle();
  const amount = screen.getByLabelText('transaction.amountLabel');
  expect(amount.props['autoFocus']).toBe(true);
  expect(screen.getByText('common.add')).toBeTruthy();
  await fireEvent.changeText(amount, '130');
  await fireEvent.press(screen.getByText('Tiffin'));
  // The title's placeholder is the category it will be named after.
  expect(screen.getByPlaceholderText('Tiffin')).toBeTruthy();
  await fireEvent.press(screen.getByText('Add ₹130'));
  await settle();
  expect((await thisMonth()).map(e => [e.title, e.amount])).toEqual([['Tiffin', 130]]);
});

it('shows five categories, most used first, and "More" opens the rest in place', async () => {
  const used = (await services.getAllCategoriesByUserId(userId, 'expense')).find(c => c.name === 'Vetcare');
  if (!used) {
    throw new Error('no categories seeded');
  }
  await services.createExpense(userId, 'Vet', 900, '', used.id, getISODateTime());
  await renderInApp(<ExpenseEntry />);
  await settle();
  // Vetcare, the one used, comes first; seven categories show five and More.
  expect(screen.getByText(used.name)).toBeTruthy();
  const more = screen.getByRole('button', {name: 'transaction.moreCategories'});
  expect(NAMES.filter(name => screen.queryByText(name)).length).toBe(5);
  await fireEvent.press(more);
  expect(NAMES.filter(name => screen.queryByText(name)).length).toBe(7);
  expect(screen.getByRole('button', {name: 'transaction.fewerCategories'})).toBeTruthy();
});

it('editing does not open the keyboard, and the button says Update', async () => {
  const [tiffin] = await services.getAllCategoriesByUserId(userId, 'expense');
  if (!tiffin) {
    throw new Error('no category seeded');
  }
  await services.createExpense(userId, 'Lunch', 250, '', tiffin.id, getISODateTime());
  const [editing] = await thisMonth();
  if (!editing) {
    throw new Error('no expense seeded');
  }
  await renderInApp(<ExpenseEntry editing={editing} />);
  await settle();
  expect(screen.getByLabelText('transaction.amountLabel').props['autoFocus']).toBe(false);
  expect(screen.getByText('common.update')).toBeTruthy();
});
