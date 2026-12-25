/**
 * N-68 (the iOS freeze class, I-038): "Pick a range" opened the range sheet
 * in the same tick the month sheet was told to hide. It waits for the hide.
 * N-69: an entry dated in a future year put that year among the chips; the
 * picker offers no year after this one.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {MonthYearPickerSheet} from '../../../../src/ui/sheets/MonthYearPickerSheet';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

afterEach(() => jest.restoreAllMocks());
const year = new Date().getFullYear();

it('N-68 the range picker opens only once the month sheet has hidden', async () => {
  let finish: () => void = () => undefined;
  const done = new Promise<void>(resolve => {
    finish = resolve;
  });
  // Only its settling is used; the sheet's own return value is not read.
  jest.spyOn(SheetManager, 'hide').mockReturnValue(done as ReturnType<typeof SheetManager.hide>);
  const onCustomRange = jest.fn();
  await renderWithTheme(
    <GestureHandlerRootView>
      <MonthYearPickerSheet
        sheetId="month-year-picker-sheet"
        payload={{selectedMonth: 0, selectedYear: year, availableYears: [year], onSelect: jest.fn(), onCustomRange}}
      />
    </GestureHandlerRootView>,
  );
  await fireEvent.press(screen.getByText('reports.rangeOpen'));
  expect(SheetManager.hide).toHaveBeenCalledWith('month-year-picker-sheet');
  expect(onCustomRange).not.toHaveBeenCalled();
  finish();
  await act(async () => {
    await done;
  });
  expect(onCustomRange).toHaveBeenCalledTimes(1);
});

it('N-69 a year after this one is not offered, though an entry is dated in it', async () => {
  await renderWithTheme(
    <GestureHandlerRootView>
      <MonthYearPickerSheet
        sheetId="month-year-picker-sheet"
        payload={{
          selectedMonth: 0,
          selectedYear: year,
          availableYears: [year - 1, year, year + 1, year + 4],
          onSelect: jest.fn(),
        }}
      />
    </GestureHandlerRootView>,
  );
  expect(screen.getByText(String(year - 1))).toBeTruthy();
  expect(screen.getByText(String(year))).toBeTruthy();
  expect(screen.queryByText(String(year + 1))).toBeNull();
  expect(screen.queryByText(String(year + 4))).toBeNull();
});
