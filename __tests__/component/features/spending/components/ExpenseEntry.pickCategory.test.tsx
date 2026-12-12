/**
 * F5, F7 (design audit 2026-12, on the D-G form): Add stays enabled without a
 * category. Pressed with none, it saves nothing and says "Pick a category"
 * above the chips, in the `error` role and announced, and the chips are
 * scrolled into view (the scroll itself: FormScroll.test). The title's return (the last text field before the
 * chips) closes the keyboard and brings the chips in. Real store, services
 * and LokiJS database; navigation is the one stand-in.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {Keyboard} from 'react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {ExpenseEntry} from '../../../../../src/features/spending/components/ExpenseEntry';
import {goBack} from '../../../../../src/platform/navigationUtils';
import * as services from '../../../../harness/services';
import {renderInApp, themeColors} from '../../../../harness/render';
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
  jest.mocked(goBack).mockClear();
});
afterEach(() => jest.restoreAllMocks());

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const thisMonth = () => services.getAllExpensesByMonth(userId, periodFor(periodKeyOf(new Date())));

it('F5: Add stays enabled with no category; pressed, it saves nothing and says to pick one', async () => {
  const colors = await themeColors();
  await renderInApp(<ExpenseEntry />);
  await settle();
  await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '130');
  const add = screen.getByRole('button', {name: 'transaction.addAmount'});
  expect(add).not.toBeDisabled();
  expect(screen.queryByText('transaction.pickCategory')).toBeNull();

  const dismiss = jest.spyOn(Keyboard, 'dismiss');
  await fireEvent.press(add);
  await settle();

  const message = screen.getByText('transaction.pickCategory');
  expect(message).toHaveProp('accessibilityLiveRegion', 'polite');
  expect(message).toHaveStyle({color: colors.error});
  // The chips are brought in (FormScroll.test proves the scroll; the test renderer measures nothing).
  expect(dismiss).toHaveBeenCalled();
  expect(await thisMonth()).toHaveLength(0);
  expect(goBack).not.toHaveBeenCalled();

  // Picking one clears the message, and Add then saves.
  await fireEvent.press(screen.getByText('Tiffin'));
  expect(screen.queryByText('transaction.pickCategory')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'transaction.addAmount'}));
  await settle();
  expect(await thisMonth()).toHaveLength(1);
});

it('F7: the title return closes the keyboard and brings the chips into view', async () => {
  await renderInApp(<ExpenseEntry />);
  await settle();
  const dismiss = jest.spyOn(Keyboard, 'dismiss');
  await fireEvent(screen.getByPlaceholderText('transaction.titlePlaceholder'), 'submitEditing');
  expect(dismiss).toHaveBeenCalled();
});
