/**
 * The quick-add sheet as the user meets it (2.8): amount first, a category
 * chip, an optional title, Save; Close or a tap outside leave without saving;
 * before onboarding it only offers to open zero. Real store, services and
 * LokiJS database; the host (window or screen) is a spy. Before this suite
 * the sheet had 4 of 24 lines covered (audit 2026-11-08 §7.6).
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {AccessibilityInfo, StyleSheet, type StyleProp, type TextStyle} from 'react-native';
import {Provider} from 'react-redux';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {QuickAddSheet} from '../../../../../src/features/widgets/quickAdd/QuickAddSheet';
import type {QuickAddHost} from '../../../../../src/features/widgets/quickAdd/host';
import * as services from '../../../../harness/services';
import {renderWithTheme} from '../../../../harness/render';
import {periodFor} from '../../../../../src/domain/period';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

const NOW = new Date(2026, 10, 15, 12, 0, 0);
let userId = '';
let fuel = '';

beforeEach(async () => {
  jest.useFakeTimers({now: NOW, advanceTimers: true});
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await services.createCategory('Groceries', userId, 'pizza', '#111111', 'expense');
  fuel = await services.createCategory('Petrol', userId, 'car', '#222222', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const open = async (ready = true) => {
  const host: QuickAddHost = {close: jest.fn(), openFull: jest.fn(), dimLeaving: jest.fn(), drawsScrim: true};
  await renderWithTheme(
    <Provider store={store}>
      <QuickAddSheet kind="expense" categoryId="" ready={ready} host={host} />
    </Provider>,
  );
  await act(() => Promise.resolve()); // the categories load
  return host;
};

/** The exit animation runs its course. */
const finishLeaving = () => act(() => jest.advanceTimersByTime(500));

it('saves what was typed in the chosen category, then closes', async () => {
  const host = await open();
  const save = screen.getByRole('button', {name: 'quickAdd.save'});
  expect(save).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('quickAdd.amount'), '45');
  await fireEvent.press(screen.getByText('Petrol'));
  await fireEvent.changeText(screen.getByLabelText('quickAdd.whatFor'), 'Top up');
  expect(save).toBeEnabled();
  await fireEvent.press(save);
  await finishLeaving();
  const saved = await services.getAllExpensesByMonth(userId, periodFor('2026-11'));
  expect(saved.map(e => [e.title, e.amount, e.category?.id])).toEqual([['Top up', 45, fuel]]);
  expect(host.close).toHaveBeenCalledTimes(1);
});

// N-64 (Wave 12): with an amount typed, Close first asks "Discard changes?" (as a screen's back
// does); Discard leaves, once the dialog has faded. Was: Close left at once. QuickAddSheet.discard.test.tsx has the rest.
it('Close leaves without saving, after Discard', async () => {
  const host = await open();
  await fireEvent.changeText(screen.getByLabelText('quickAdd.amount'), '45');
  const [scrim, closeButton] = screen.getAllByRole('button', {name: 'quickAdd.close'});
  expect(scrim).toBeDefined();
  if (!closeButton) {
    throw new Error('no Close button');
  }
  await fireEvent.press(closeButton);
  expect(host.close).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', {name: 'dialog.discard'}));
  await finishLeaving();
  await finishLeaving();
  expect(host.close).toHaveBeenCalledTimes(1);
  expect(await services.getAllExpensesByMonth(userId, periodFor('2026-11'))).toEqual([]);
});

it('before onboarding, only offers to open zero', async () => {
  const host = await open(false);
  expect(screen.getByText('quickAdd.notReady')).toBeOnTheScreen();
  expect(screen.queryByLabelText('quickAdd.amount')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'quickAdd.openZero'}));
  await finishLeaving();
  expect(host.openFull).toHaveBeenCalledWith('expense');
});

/**
 * Q1 (design audit 2026-12): the note was a raw TextInput with no font family,
 * so it fell back to the system font. It is the app's field now (X9), in the app's font.
 */
it('Q1: the note field uses the app font, like every other field', async () => {
  await open();
  const note = screen.getByLabelText('quickAdd.whatFor');
  const style = StyleSheet.flatten(note.props['style'] as StyleProp<TextStyle>) ?? {}; // a host style prop
  expect(style.fontFamily).toBe('GoogleSansCode-Medium');
});

/** manual-2026-12 QADD-015 (F83, owner C24): Save turned off with nothing said for a long note. */
it('says why Save is off when a money-in note is over 50 characters', async () => {
  const host: QuickAddHost = {close: jest.fn(), openFull: jest.fn(), dimLeaving: jest.fn(), drawsScrim: true};
  await renderWithTheme(
    <Provider store={store}>
      <QuickAddSheet kind="income" categoryId="" ready host={host} />
    </Provider>,
  );
  await act(() => Promise.resolve()); // the categories load
  await fireEvent.changeText(screen.getByPlaceholderText('quickAdd.note'), 'a'.repeat(51));
  expect(screen.getByText('Note can be up to 50 characters.')).toBeTruthy();
});

/** manual-2026-12 F37 (B21): an amount of 0 or over the limit turned Save off with nothing said. */
it('says why Save is off for an amount of 0 or over the limit, and nothing before one is typed', async () => {
  const host: QuickAddHost = {close: jest.fn(), openFull: jest.fn(), dimLeaving: jest.fn(), drawsScrim: true};
  await renderWithTheme(
    <Provider store={store}>
      <QuickAddSheet kind="income" categoryId="" ready host={host} />
    </Provider>,
  );
  await act(() => Promise.resolve()); // the categories load
  expect(screen.queryByText(/^Amount /)).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('quickAdd.amount'), '0');
  expect(screen.getByText(/^Amount must be at least /)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('quickAdd.amount'), '100000000001');
  expect(screen.getByText(/^Amount cannot exceed /)).toBeTruthy();
  expect(screen.getByRole('button', {name: 'quickAdd.save'})).toBeDisabled();
});
