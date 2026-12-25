/**
 * N-64 (Wave 12, owner ruling): a typed amount is never dropped without a
 * word. The quick-add sheet asks the screens' question ("Discard changes?",
 * Discard / Keep editing) before a tap outside, Close or Back drops what was
 * typed; with nothing typed it leaves at once, as before. Once the sheet is
 * saving or leaving (Save, More details), nothing asks: no dialog over a
 * sheet on its way out. Discard leaves only
 * once the dialog has faded (iOS: the sheet's screen must not be dismissed
 * while the dialog it presented is still going away, I-038 class).
 * Real store, services and LokiJS database; the host is a spy.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {AccessibilityInfo, BackHandler} from 'react-native';
import {Provider} from 'react-redux';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {QuickAddSheet} from '../../../../../src/features/widgets/quickAdd/QuickAddSheet';
import type {QuickAddHost} from '../../../../../src/features/widgets/quickAdd/host';
import type {QuickAddPrefill} from '../../../../../src/features/widgets/quickAdd/useQuickAdd';
import * as services from '../../../../harness/services';
import {renderWithTheme} from '../../../../harness/render';
import {periodFor} from '../../../../../src/domain/period';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

const NOW = new Date(2026, 10, 15, 12, 0, 0);
let userId = '';
/** Back handlers in the order they were added; Back runs the last one first, as React Native does. */
type BackPress = Parameters<typeof BackHandler.addEventListener>[1];
let backHandlers: BackPress[] = [];

beforeEach(async () => {
  jest.useFakeTimers({now: NOW, advanceTimers: true});
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  backHandlers = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    backHandlers.push(handler);
    return {remove: () => (backHandlers = backHandlers.filter(h => h !== handler))};
  });
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await services.createCategory('Groceries', userId, 'pizza', '#111111', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const open = async (prefill?: QuickAddPrefill, kind: 'expense' | 'income' = 'expense') => {
  const host: QuickAddHost = {close: jest.fn(), openFull: jest.fn(), dimLeaving: jest.fn(), drawsScrim: true};
  await renderWithTheme(
    <Provider store={store}>
      <QuickAddSheet kind={kind} categoryId="" ready host={host} prefill={prefill} />
    </Provider>,
  );
  await act(() => Promise.resolve()); // the categories load
  return host;
};

const typeAmount = (value: string) => fireEvent.changeText(screen.getByLabelText('quickAdd.amount'), value);
/** The see-through area around the card (the first of the two "Close" buttons). */
const tapOutside = async () => {
  const [scrim] = screen.getAllByRole('button', {name: 'quickAdd.close'});
  if (!scrim) {
    throw new Error('no scrim');
  }
  await fireEvent.press(scrim);
};
const pressBack = () =>
  act(() => {
    for (const handler of [...backHandlers].reverse()) {
      if (handler({type: 'hardwareBackPress', timeStamp: Date.now()})) {
        return;
      }
    }
  });
/** The dialog's fade and the sheet's exit animation run their course. */
const settle = async () => {
  for (let step = 0; step < 4; step++) {
    await act(() => jest.advanceTimersByTime(300));
  }
};
const savedNothing = async () => expect(await services.getAllExpensesByMonth(userId, periodFor('2026-11'))).toEqual([]);

it('asks before a tap outside drops a typed amount, and saves nothing', async () => {
  const host = await open();
  await typeAmount('45');
  await tapOutside();
  await settle();
  expect(screen.getByText('dialog.discardChanges')).toBeOnTheScreen();
  expect(screen.getByRole('button', {name: 'dialog.discard'})).toBeOnTheScreen();
  expect(screen.getByRole('button', {name: 'dialog.keepEditing'})).toBeOnTheScreen();
  expect(host.close).not.toHaveBeenCalled();
  await savedNothing();
});

it('leaves on Discard, once the dialog has gone, and saves nothing', async () => {
  const host = await open();
  await typeAmount('45');
  await tapOutside();
  await fireEvent.press(screen.getByRole('button', {name: 'dialog.discard'}));
  // The dialog is still fading: the sheet has not started to leave.
  expect(host.dimLeaving).not.toHaveBeenCalled();
  await settle();
  expect(host.close).toHaveBeenCalledTimes(1);
  await savedNothing();
});

it('stays open with the amount on Keep editing', async () => {
  const host = await open();
  await typeAmount('45');
  await tapOutside();
  await fireEvent.press(screen.getByRole('button', {name: 'dialog.keepEditing'}));
  await settle();
  expect(host.close).not.toHaveBeenCalled();
  expect(host.dimLeaving).not.toHaveBeenCalled();
  expect(screen.getByLabelText('quickAdd.amount').props['value']).toBe('45');
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
});

it('asks before Back drops a typed amount', async () => {
  const host = await open();
  await typeAmount('45');
  await pressBack();
  await settle();
  expect(screen.getByText('dialog.discardChanges')).toBeOnTheScreen();
  expect(host.close).not.toHaveBeenCalled();
});

it('leaves at once, with no question, when nothing was typed', async () => {
  const host = await open();
  await tapOutside();
  await settle();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(host.close).toHaveBeenCalledTimes(1);
});

it('leaves at once when what was typed was taken back out', async () => {
  const host = await open();
  await typeAmount('45');
  await typeAmount('');
  await pressBack();
  await settle();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(host.close).toHaveBeenCalledTimes(1);
});

it('Close asks the same way', async () => {
  const host = await open();
  await typeAmount('45');
  const [, closeButton] = screen.getAllByRole('button', {name: 'quickAdd.close'});
  if (!closeButton) {
    throw new Error('no Close button');
  }
  await fireEvent.press(closeButton);
  expect(screen.getByText('dialog.discardChanges')).toBeOnTheScreen();
  expect(host.close).not.toHaveBeenCalled();
});

it('an "add again" sheet, opened filled in and left as it was, leaves with no question', async () => {
  const host = await open({amount: '120', text: 'Lunch'});
  expect(screen.getByLabelText('quickAdd.amount').props['value']).toBe('120');
  await tapOutside();
  await settle();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(host.close).toHaveBeenCalledTimes(1);
});

it('after Save, a tap outside or Back asks nothing: the sheet is already leaving', async () => {
  const host = await open();
  await typeAmount('45');
  await fireEvent.press(screen.getByText('Groceries'));
  await fireEvent.press(screen.getByRole('button', {name: 'quickAdd.save'}));
  await tapOutside();
  await pressBack();
  await settle();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(host.close).toHaveBeenCalledTimes(1);
  expect(await services.getAllExpensesByMonth(userId, periodFor('2026-11'))).toHaveLength(1);
});

it('after More details, Back asks nothing: the sheet is already leaving', async () => {
  const host = await open();
  await typeAmount('45');
  await fireEvent.press(screen.getByRole('button', {name: 'quickAdd.moreDetails'}));
  await pressBack();
  await settle();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(host.openFull).toHaveBeenCalledWith('expense');
  expect(host.close).not.toHaveBeenCalled();
});

/**
 * Audit 2026-12-24 B153 (QADD-108): the full Money in form opens empty (only a spent entry's
 * typed fields are carried), so "More details" dropped a typed amount and note without a word.
 * It asks the same question first; with nothing typed it goes at once.
 */
describe('Money in, "More details"', () => {
  it('asks before dropping what was typed, and only Discard opens the full form', async () => {
    const host = await open(undefined, 'income');
    await typeAmount('100');
    await fireEvent.changeText(screen.getByPlaceholderText('quickAdd.note'), 'Gift');
    await fireEvent.press(screen.getByRole('button', {name: 'quickAdd.moreDetails'}));
    await settle();
    expect(screen.getByText('dialog.discardChanges')).toBeOnTheScreen();
    expect(host.openFull).not.toHaveBeenCalled();
    expect(host.dimLeaving).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', {name: 'dialog.keepEditing'}));
    await settle();
    expect(host.openFull).not.toHaveBeenCalled();
    expect(screen.getByLabelText('quickAdd.amount').props['value']).toBe('100');

    await fireEvent.press(screen.getByRole('button', {name: 'quickAdd.moreDetails'}));
    await fireEvent.press(screen.getByRole('button', {name: 'dialog.discard'}));
    await settle();
    expect(host.openFull).toHaveBeenCalledWith('income');
  });

  it('goes at once when nothing was typed', async () => {
    const host = await open(undefined, 'income');
    await fireEvent.press(screen.getByRole('button', {name: 'quickAdd.moreDetails'}));
    await settle();
    expect(screen.queryByText('dialog.discardChanges')).toBeNull();
    expect(host.openFull).toHaveBeenCalledWith('income');
  });
});
