/**
 * The month picker. N163 (design audit 2026-12): an unpicked year or month
 * sits on `controlFill`, the fill every unselected chip uses (X5), not on
 * `secondaryAccent`, which vanished on the light sheet; the picked one is
 * `positiveFill`.
 * Fix run F1: F49 (A-010, I-011; ruling C14: every year from the first
 * entry's year to this year), F51 (A-303, B18: Done opened a future month).
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {MonthYearPickerSheet} from '../../../../src/ui/sheets/MonthYearPickerSheet';
import {renderWithTheme, themeColors} from '../../../harness/render';
import {getMonthNamesShort} from '../../../../src/platform/dateFormat';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

const fillOf = (name: string): unknown =>
  StyleSheet.flatten(screen.getByRole('button', {name}).props['style']).backgroundColor;

it('draws the unpicked months on controlFill and the picked one on positiveFill', async () => {
  const colors = await themeColors();
  const year = new Date().getFullYear() - 1;
  const [january, february] = getMonthNamesShort();
  await renderWithTheme(
    // The sheet's year strip is the actions-sheet ScrollView, a gesture view.
    <GestureHandlerRootView>
      <MonthYearPickerSheet
        sheetId="month-year-picker-sheet"
        payload={{selectedMonth: 0, selectedYear: year, availableYears: [year], onSelect: jest.fn()}}
      />
    </GestureHandlerRootView>,
  );
  expect(fillOf(String(january))).toBe(colors.positiveFill);
  expect(fillOf(String(february))).toBe(colors.controlFill);
});

// Device pass 2026-12-05: the month cells were 38 dp (10 padding around a meta line). They wrap
// with an 8 gap, so a slop would overlap the next row: each cell is a 48 box.
it('each month cell is a 48 tall target', async () => {
  const year = new Date().getFullYear() - 1;
  const [january] = getMonthNamesShort();
  await renderWithTheme(
    <GestureHandlerRootView>
      <MonthYearPickerSheet
        sheetId="month-year-picker-sheet"
        payload={{selectedMonth: 0, selectedYear: year, availableYears: [year], onSelect: jest.fn()}}
      />
    </GestureHandlerRootView>,
  );
  const cell = screen.getByRole('button', {name: String(january)});
  expect(Number(StyleSheet.flatten(cell.props['style']).minHeight ?? 0)).toBeGreaterThanOrEqual(48);
});

// Verify 2026-12-06 §3: the year chips were 44 (gs.minTouch) with no slop. They are 48 boxes too.
it('each year chip is a 48 tall target', async () => {
  const year = new Date().getFullYear() - 1;
  await renderWithTheme(
    <GestureHandlerRootView>
      <MonthYearPickerSheet
        sheetId="month-year-picker-sheet"
        payload={{selectedMonth: 0, selectedYear: year, availableYears: [year], onSelect: jest.fn()}}
      />
    </GestureHandlerRootView>,
  );
  const chip = screen.getByRole('button', {name: String(year)});
  // The chip's box is the button's one inner View.
  const inner = chip.children[0];
  const minHeight =
    typeof inner === 'string' || inner === undefined ? 0 : StyleSheet.flatten(inner.props['style']).minHeight;
  expect(Number(minHeight)).toBeGreaterThanOrEqual(48);
});

const show = async (payload: {selectedMonth: number; selectedYear: number; availableYears: number[]}) => {
  const onSelect = jest.fn();
  await renderWithTheme(
    <GestureHandlerRootView>
      <MonthYearPickerSheet sheetId="month-year-picker-sheet" payload={{...payload, onSelect}} />
    </GestureHandlerRootView>,
  );
  return onSelect;
};

// C14: the years run from the first entry's year to this year, an empty year between them included.
it('offers every year from the first entry’s year to this year, an empty one between them included', async () => {
  const thisYear = new Date().getFullYear();
  await show({selectedMonth: 0, selectedYear: thisYear, availableYears: [thisYear - 3, thisYear]});
  for (const year of [thisYear - 3, thisYear - 2, thisYear - 1, thisYear]) {
    expect(screen.getByRole('button', {name: String(year)})).toBeTruthy();
  }
  expect(screen.queryByRole('button', {name: String(thisYear - 4)})).toBeNull();
});

/** Every timer API but Date: only "today" is fixed. */
const fakeDateOnly = (now: Date) =>
  jest.useFakeTimers({
    now,
    doNotFake: [
      'setTimeout',
      'clearTimeout',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'nextTick',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'hrtime',
      'performance',
    ],
  });

// REP-014 (it cannot happen in December): November picked in last year, then this year's chip.
it('does not open a future month left selected after switching to this year', async () => {
  fakeDateOnly(new Date(2026, 5, 15, 12));
  try {
    const months = getMonthNamesShort();
    const onSelect = await show({selectedMonth: 5, selectedYear: 2026, availableYears: [2025, 2026]});
    await fireEvent.press(screen.getByRole('button', {name: '2025'}));
    await fireEvent.press(screen.getByRole('button', {name: String(months[10])}));
    await fireEvent.press(screen.getByRole('button', {name: '2026'}));
    expect(screen.getByRole('button', {name: String(months[10])})).toBeDisabled();
    await fireEvent.press(screen.getByText('common.done'));
    expect(onSelect).toHaveBeenCalledTimes(1);
    const [monthIndex, year] = onSelect.mock.calls[0] as [number, number]; // onSelect's own arguments
    expect(year).toBe(2026);
    expect(monthIndex).toBeLessThanOrEqual(5);
  } finally {
    jest.useRealTimers();
  }
});

// Phase 4 review: a year after this one (an entry dated ahead) has every month disabled, and Done
// opened its January. Done now opens the latest month there is: this month, this year.
it('opens this month, not a future January, when Done is pressed on a year after this one', async () => {
  fakeDateOnly(new Date(2026, 5, 15, 12));
  try {
    // N-69 (launch fix run): a later year is no longer a chip, so the sheet is opened on one.
    const onSelect = await show({selectedMonth: 3, selectedYear: 2027, availableYears: [2026, 2027]});
    expect(screen.queryByRole('button', {name: '2027'})).toBeNull();
    await fireEvent.press(screen.getByText('common.done'));
    expect(onSelect.mock.calls).toEqual([[5, 2026]]);
  } finally {
    jest.useRealTimers();
  }
});
