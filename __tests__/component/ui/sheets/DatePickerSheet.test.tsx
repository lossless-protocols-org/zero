/**
 * The in-app date sheet (iOS dates, every platform's Repeat end day).
 * F20 (design audit 2026-12): Cancel is ink, not red (it is no warning), Done
 * semibold ink. F18: an optional action under the wheel clears the day.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {DatePickerSheet} from '../../../../src/ui/sheets/DatePickerSheet';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

beforeEach(() => {
  jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

it('F20: Cancel and Done are ink, Done semibold; neither is red', async () => {
  const colors = await themeColors();
  await renderWithTheme(<DatePickerSheet sheetId="date-picker-sheet" payload={{onSelect: jest.fn()}} />);
  expect(screen.getByText('common.cancel')).toHaveStyle({color: colors.primaryText});
  expect(screen.getByText('common.done')).toHaveStyle({color: colors.primaryText});
  // Semibold is a face of its own (the app face's weights are families), so Done's differs from Cancel's.
  const family = (text: string) => StyleSheet.flatten(screen.getByText(text).props['style']).fontFamily;
  expect(family('common.done')).not.toBe(family('common.cancel'));
  expect(screen.queryByRole('button', {name: 'No end date'})).toBeNull();
});

it('F18: with a clear action, it is offered under the wheel and clears', async () => {
  const onClear = jest.fn();
  const onSelect = jest.fn();
  await renderWithTheme(
    <DatePickerSheet
      sheetId="date-picker-sheet"
      payload={{selectedDate: '2027-03-01T00:00:00', onSelect, clearLabel: 'No end date', onClear}}
    />,
  );
  await fireEvent.press(screen.getByRole('button', {name: 'No end date'}));
  expect(onClear).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
  expect(SheetManager.hide).toHaveBeenCalledWith('date-picker-sheet');
});
