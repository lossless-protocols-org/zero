/**
 * N-64 (Wave 12, owner ruling): a typed budget is never dropped without a
 * word. A tap outside, a swipe down, Back or Close hide the sheet as before; once
 * its Modal is gone (react-native-actions-sheet calls the sheet's onClose only
 * then on iOS), a sheet with unsaved changes asks the screens' question. Discard: gone, nothing saved. Keep editing: the sheet
 * comes back with what was typed, once the dialog has faded. Never a dialog
 * over a sheet that is still going away (I-038 class). Save and Remove leave
 * with no question; an untouched sheet closes as before.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {BudgetSheet} from '../../../../src/ui/sheets/BudgetSheet';
import {renderInApp} from '../../../harness/render';
import {setMockTranslations} from '../../../harness/mocks/reactI18next';
import type {BudgetScopeList} from '../../../../src/domain/budgetScopes';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

/**
 * The sheet's wrapper as the library drives it: its children, its close
 * button, and `onClose`, which the library calls once the sheet is gone,
 * whatever closed it (tap outside, swipe, Back, or SheetManager.hide).
 */
const mockSheet: {onClose: (() => void) | undefined} = {onClose: undefined};
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => {
  const {TouchableOpacity, View} = require('react-native');
  const ReactInMock = require('react');
  return {
    CustomBottomSheet: ({
      children,
      header,
      onClose,
    }: {
      children: React.ReactNode;
      header?: {onClosePress?: () => void};
      onClose?: () => void;
    }) => {
      mockSheet.onClose = onClose;
      return ReactInMock.createElement(
        View,
        null,
        header?.onClosePress
          ? ReactInMock.createElement(TouchableOpacity, {
              accessibilityRole: 'button',
              accessibilityLabel: 'close-sheet',
              onPress: header.onClosePress,
            })
          : null,
        children,
      );
    },
  };
});

let shows: unknown[][] = [];
beforeEach(() => {
  setMockTranslations({'sheets.scopeChip': '{{name}} · {{amount}}'});
  jest.useFakeTimers({advanceTimers: true});
  shows = [];
  // A hide (the close button, Save, Remove) ends, as in the library, with onClose once the sheet is gone.
  jest.spyOn(SheetManager, 'hide').mockImplementation(() => {
    mockSheet.onClose?.();
    return Promise.resolve(undefined);
  });
  jest.spyOn(SheetManager, 'show').mockImplementation((...args: unknown[]) => {
    shows.push(args);
    return Promise.resolve(undefined);
  });
});
afterEach(() => {
  jest.useRealTimers();
  setMockTranslations({});
  jest.restoreAllMocks();
  mockSheet.onClose = undefined;
});

const SCOPES: BudgetScopeList = [
  {categoryId: '', name: 'Overall', isRecurring: true},
  {categoryId: 'food', name: 'Tiffin', isRecurring: true, currentAmount: 3000},
];

const payloadOf = (onSave = jest.fn(), onRemove = jest.fn()) => ({
  currencySymbol: '₹',
  currencyCode: 'INR',
  monthLabel: 'December',
  onSave,
  onRemove,
  scopes: SCOPES,
});

type Payload = ReturnType<typeof payloadOf>;
const sheetOf = (payload: Payload, key = 'first') => <BudgetSheet key={key} sheetId="budget-sheet" payload={payload} />;
const open = (payload: Payload) => renderInApp(sheetOf(payload));

const amount = () => screen.getByLabelText('sheets.monthlyBudgetLabel');
/** A tap outside, a swipe down or Back: the library hides the sheet, then calls onClose. */
const closedBySystem = () => act(() => mockSheet.onClose?.());
/** The dialog's fade runs its course. */
const settle = async () => {
  for (let step = 0; step < 4; step++) {
    await act(() => jest.advanceTimersByTime(300));
  }
};

it('asks once the sheet is gone when a typed amount would be dropped, and saves nothing', async () => {
  const payload = payloadOf();
  await open(payload);
  await fireEvent.changeText(amount(), '1500');
  await closedBySystem();
  expect(screen.getByText('dialog.discardChanges')).toBeOnTheScreen();
  expect(screen.getByRole('button', {name: 'dialog.discard'})).toBeOnTheScreen();
  expect(screen.getByRole('button', {name: 'dialog.keepEditing'})).toBeOnTheScreen();
  expect(payload.onSave).not.toHaveBeenCalled();
});

it('the close button asks the same way, once the sheet is gone', async () => {
  const payload = payloadOf();
  await open(payload);
  await fireEvent.changeText(amount(), '1500');
  await fireEvent.press(screen.getByRole('button', {name: 'close-sheet'}));
  expect(SheetManager.hide).toHaveBeenCalledWith('budget-sheet');
  expect(screen.getByText('dialog.discardChanges')).toBeOnTheScreen();
  expect(payload.onSave).not.toHaveBeenCalled();
});

it('Discard leaves it closed, with nothing saved', async () => {
  const payload = payloadOf();
  await open(payload);
  await fireEvent.changeText(amount(), '1500');
  await closedBySystem();
  await fireEvent.press(screen.getByRole('button', {name: 'dialog.discard'}));
  await settle();
  expect(shows).toEqual([]);
  expect(payload.onSave).not.toHaveBeenCalled();
});

it('Keep editing brings the sheet back with what was typed, once the dialog has faded', async () => {
  const payload = payloadOf();
  const first = await open(payload);
  await fireEvent.press(screen.getByText(/^Tiffin/));
  await fireEvent.changeText(screen.getByLabelText('sheets.categoryBudgetLabel'), '4500');
  await closedBySystem();
  await fireEvent.press(screen.getByRole('button', {name: 'dialog.keepEditing'}));
  // Not over the dialog while it is still going away.
  expect(shows).toEqual([]);
  await settle();
  expect(shows).toEqual([['budget-sheet', {payload}]]);
  // The library mounts the sheet again (a new key: a new mount, under the same app root).
  await first.rerender(sheetOf(payload, 'again'));
  expect(screen.getByLabelText('sheets.categoryBudgetLabel').props['value']).toBe('4,500');
  // Still unsaved: a tap outside asks again; Discard leaves it.
  await closedBySystem();
  await fireEvent.press(screen.getByRole('button', {name: 'dialog.discard'}));
  await settle();
  expect(shows).toHaveLength(1);
  // A later, fresh open starts from the stored budget again.
  await first.rerender(sheetOf(payload, 'fresh'));
  expect(amount().props['value']).toBe('');
});

it('a draft kept for one showing is not handed to a showing with another payload', async () => {
  const payload = payloadOf();
  const first = await open(payload);
  await fireEvent.changeText(amount(), '1500');
  await closedBySystem();
  await fireEvent.press(screen.getByRole('button', {name: 'dialog.keepEditing'}));
  await settle();
  await first.rerender(sheetOf(payloadOf(), 'other'));
  expect(amount().props['value']).toBe('');
});

it('closes with no question when nothing changed, or after switching scope only', async () => {
  await open(payloadOf());
  await closedBySystem();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  await fireEvent.press(screen.getByText(/^Tiffin/));
  await closedBySystem();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  await settle();
  expect(shows).toEqual([]);
});

it('Save leaves with no question and saves', async () => {
  const payload = payloadOf();
  await open(payload);
  await fireEvent.changeText(amount(), '1500');
  await fireEvent.press(screen.getByRole('button', {name: 'common.save'}));
  await settle();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(payload.onSave).toHaveBeenCalledWith(1500, true, undefined);
});

it('Remove leaves with no question, even after a change', async () => {
  const payload = payloadOf();
  await open(payload);
  await fireEvent.press(screen.getByText(/^Tiffin/));
  await fireEvent.changeText(screen.getByLabelText('sheets.categoryBudgetLabel'), '4500');
  await fireEvent.press(screen.getByRole('button', {name: 'sheets.removeBudget'}));
  await settle();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(payload.onRemove).toHaveBeenCalledWith(true, 'food');
});
