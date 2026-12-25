/**
 * ADD-2 (QA 2026-11-23): a refund row on the expense's edit screen is read
 * aloud as "Refund on <the expense>", never "Refund on Refunds" (the section
 * heading it used to fall back to when the refund had no note). A refund
 * with a note says it too. Real LokiJS database, real edit form.
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {ExpenseEntry} from '../../../../../src/features/spending/components/ExpenseEntry';
import {createRefund} from '../../../../../src/data/services/refundService';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {navigate} from '../../../../../src/platform/navigationUtils';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
// An edit lists the expense's refunds, read on focus; rendered alone, mounted is focused.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

let userId = '';
let expenseId = '';

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  const grocery = await services.createCategory('Grocery', userId, 'basket', '#111111', 'expense');
  expenseId = await services.createExpense(userId, 'Groceries', 900, '', grocery, '2026-11-12T10:00:00');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
  setMockTranslations({
    'refund.rowLabel': 'Refund on {{title}}, {{amount}} back, {{date}}',
    'refund.rowLabelNote': 'Refund on {{title}}, {{note}}, {{amount}} back, {{date}}',
  });
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

const openEdit = async () => {
  const editing = await services.getExpenseById(expenseId);
  if (!editing) {
    throw new Error('no expense');
  }
  await renderInApp(<ExpenseEntry editing={editing} />);
  await settle();
  await settle();
};

it('ADD-2 a refund with no note is read as a refund on the expense, not "on Refunds"', async () => {
  await createRefund(expenseId, {amount: 200, date: '2026-11-22', note: ''});
  await openEdit();
  expect(screen.getByLabelText(/^Refund on Groceries, .*200.* back, /)).toBeTruthy();
  expect(screen.queryByLabelText(/Refund on Refunds/)).toBeNull();
});

it('ADD-2 a refund with a note names the expense and the note', async () => {
  await createRefund(expenseId, {amount: 200, date: '2026-11-22', note: 'returned one bag'});
  await openEdit();
  expect(screen.getByLabelText(/^Refund on Groceries, returned one bag, .*200.* back, /)).toBeTruthy();
});

/**
 * F16 (design audit 2026-12): refunds are a grouped list "Refunds" at the
 * form's end, each refund a row and then a "Got money back ›" row, never a
 * small ghost button inside the form body.
 */
describe('F16 the Refunds group', () => {
  it('heads the group, lists each refund as a row, then "Got money back" as a row with a chevron', async () => {
    await createRefund(expenseId, {amount: 200, date: '2026-11-22', note: ''});
    await openEdit();
    expect(screen.getByRole('header', {name: 'refund.section'})).toBeTruthy();
    const refundRow = screen.getByLabelText(/^Refund on Groceries, /);
    const more = screen.getByRole('button', {name: 'refund.gotMoneyBack'});
    expect(within(more).getByTestId('row-chevron')).toBeTruthy();
    expect(within(refundRow).getByTestId('row-chevron')).toBeTruthy();
    await fireEvent.press(more);
    expect(navigate).toHaveBeenLastCalledWith('RefundScreen', {expenseId});
  });

  it('with nothing refunded yet, the group is the heading and the "Got money back" row', async () => {
    await openEdit();
    expect(screen.getByRole('header', {name: 'refund.section'})).toBeTruthy();
    expect(within(screen.getByRole('button', {name: 'refund.gotMoneyBack'})).getByTestId('row-chevron')).toBeTruthy();
  });
});
