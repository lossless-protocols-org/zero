/**
 * M13 (v2.7.1): the Reports month calendar, split out of ReportsScreen: one
 * cell per day after the week-start blanks, full weeks of seven equal
 * columns, and days a screen reader names by date (with the spend).
 */
import React from 'react';
import {fireEvent, within} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {MonthCalendarHeatmap} from '../../../../../src/features/reports/components/MonthCalendarHeatmap';
import {renderWithTheme, themeColors} from '../../../../harness/render';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {periodFor} from '../../../../../src/domain/period';

const mockNavigate = jest.fn();
jest.mock('../../../../../src/platform/navigationUtils', () => ({
  navigate: (...args: unknown[]) => mockNavigate(...args),
}));
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
beforeAll(() => setMockTranslations({'common.fieldValue': '{{field}}, {{value}}'}));
jest.mock('../../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `₹${n}`}));

// October 2026 starts on a Thursday.
const props = {period: periodFor('2026-10'), dayNames: ['S', 'M', 'T', 'W', 'T', 'F', 'S']};
type WeekStart = 'sunday' | 'monday';
const show = (weekStart: WeekStart, transactions: Array<{date: string; amount: number}> = []) =>
  renderWithTheme(<MonthCalendarHeatmap {...props} transactions={transactions} weekStart={weekStart} />);
const byTestId = (view: Awaited<ReturnType<typeof show>>, id: string) =>
  view.container.queryAll(node => node.props['testID'] === id);
const flat = (style: unknown) => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host View's style prop

it('leads with blanks for the week start, then one cell per day', async () => {
  const sunday = await show('sunday');
  const monday = await show('monday');
  expect(byTestId(sunday, 'calendar-blank')).toHaveLength(4);
  expect(byTestId(monday, 'calendar-blank')).toHaveLength(3);
  expect(sunday.getAllByRole('button')).toHaveLength(31);
});

it('lays the month out as full weeks of seven equal columns, on any width', async () => {
  const sunday = await show('sunday');
  const monday = await show('monday');
  // 4 + 31 = 35 cells: five full weeks. 3 + 31 = 34: five weeks, the last padded.
  expect(byTestId(sunday, 'calendar-week')).toHaveLength(5);
  expect(byTestId(monday, 'calendar-week')).toHaveLength(5);
  for (const week of [...byTestId(sunday, 'calendar-week'), ...byTestId(monday, 'calendar-week')]) {
    expect(week.children).toHaveLength(7);
  }
  // Same border on every cell: Yoga counts it in a flex item's minimum basis,
  // so borderless blanks made the first week's columns 3.7 pt off the rest
  // (measured on an iPhone 16).
  for (const week of byTestId(monday, 'calendar-week')) {
    const borders = week.children.map(cell =>
      typeof cell === 'string' ? -1 : (flat(cell.props['style']).borderWidth ?? 0),
    );
    expect(new Set(borders)).toEqual(new Set([1]));
  }
  // Weekday names grow at most 1.3×: at the largest text they ran together ("SunMonTue").
  const headers = sunday.container.queryAll(
    node => node.type === 'Text' && ['S', 'M', 'T', 'W', 'F'].includes(node.children.join('')),
  );
  expect(headers).toHaveLength(7);
  expect(headers.every(h => h.props['maxFontSizeMultiplier'] === 1.3)).toBe(true);
  // No percentage widths: columns share the row, so 7 always fill it exactly.
  expect(JSON.stringify(sunday.toJSON())).not.toMatch(/"width":"[\d.]+%"/);
});

it('each day is a button a screen reader names by date, with the spend when there is one', async () => {
  const view = await show('sunday', [{date: '2026-10-05T10:00:00', amount: 12}]);
  const cells = view.getAllByRole('button');
  const fifth = cells[4]?.props['accessibilityLabel'];
  const sixth = cells[5]?.props['accessibilityLabel'];
  expect(fifth).toMatch(/5/);
  expect(fifth).toContain('2026');
  expect(fifth).toContain('₹12');
  expect(sixth).toMatch(/6/);
  expect(sixth).not.toContain('₹');
});

it('days are drawn 36 pt tall but stay 44 pt to touch (the grid had grown to 44 pt rows)', async () => {
  const view = await show('sunday');
  for (const cell of view.getAllByRole('button')) {
    const style = flat(cell.props['style']);
    const slop = cell.props['hitSlop'] as {top: number; bottom: number}; // the cell passes an edge object
    expect(style.height).toBe(36);
    expect(style.minHeight).toBeUndefined();
    expect(36 + slop.top + slop.bottom).toBeGreaterThanOrEqual(44);
  }
});

// I-453 (REP-049, F78): at the largest text a 36 pt square under a seventh of the row held a full-size
// number: "1"–"9" lost their bottom half and "10", "11", "12" ran into each other ("1011112"). The
// number grows as far as the weekday names above it (1.3×) and stays on one line; the day's date and
// spend are spoken in full, and its transactions are a tap away at any size.
it('keeps every day number inside its square at the largest text: grown as the weekday names, on one line', async () => {
  const view = await show('sunday');
  for (const cell of view.getAllByRole('button')) {
    const number = cell.children[0];
    expect(number).toBeDefined();
    if (number === undefined || typeof number === 'string') continue;
    expect(number.props['maxFontSizeMultiplier']).toBe(1.3);
    expect(number.props['numberOfLines']).toBe(1);
  }
});

it('opens the tapped day', async () => {
  const view = await show('sunday', [{date: '2026-10-05T10:00:00', amount: 12}]);
  const fifth = view.getAllByRole('button')[4];
  if (!fifth) {
    throw new Error('no fifth day');
  }
  await fireEvent.press(fifth);
  expect(mockNavigate).toHaveBeenCalledWith('EverydayTransactionScreen', {isDate: '2026-10-05'});
});

// 3.0 (P11): a month that starts on the user's salary day.
describe('a month from the 7th', () => {
  // 7 October 2026 is a Wednesday; the month runs to 6 November: 31 days.
  const fromSeventh = (transactions: Array<{date: string; amount: number}> = []) =>
    renderWithTheme(
      <MonthCalendarHeatmap
        period={periodFor('2026-10', 7)}
        dayNames={props.dayNames}
        transactions={transactions}
        weekStart="sunday"
      />,
    );

  it('starts under its own weekday and shows each day’s own number, across the month end', async () => {
    const view = await fromSeventh();
    expect(byTestId(view, 'calendar-blank')).toHaveLength(3);
    const cells = view.getAllByRole('button');
    expect(cells).toHaveLength(31);
    const numbers = cells.map(cell => within(cell).getByText(/^\d+$/).props['children'] as number);
    expect(numbers.slice(0, 3)).toEqual([7, 8, 9]);
    expect(numbers.slice(24, 27)).toEqual([31, 1, 2]);
    expect(numbers.at(-1)).toBe(6);
  });

  it('shades and opens a day of the next calendar month that belongs to this one', async () => {
    const view = await fromSeventh([
      {date: '2026-11-03T10:00:00', amount: 40},
      // The 6th of October is last month's: not drawn here at all.
      {date: '2026-10-06T10:00:00', amount: 999},
    ]);
    const third = view.getAllByRole('button')[27];
    if (!third) {
      throw new Error('no cell for 3 November');
    }
    expect(third.props['accessibilityLabel']).toContain('₹40');
    await fireEvent.press(third);
    expect(mockNavigate).toHaveBeenCalledWith('EverydayTransactionScreen', {isDate: '2026-11-03'});
    expect(view.queryByLabelText(/₹999/)).toBeNull();
  });
});

/**
 * RP4, NEW-11 (design audit 2026-12): the shades were alphas of one green, so
 * neighbouring levels were 1.26–1.41:1 apart in light, and the legend drew five
 * levels (from 0.1) where the days used four (from 0.3). Four solid steps per
 * theme, and the legend draws exactly them, after "none".
 */
it('shades a day by one of four solid steps, and the legend shows none and the same four', async () => {
  const colors = await themeColors();
  const view = await show('sunday', [
    {date: '2026-10-01T10:00:00', amount: 100},
    {date: '2026-10-02T10:00:00', amount: 60},
    {date: '2026-10-03T10:00:00', amount: 30},
    {date: '2026-10-04T10:00:00', amount: 10},
  ]);
  const cells = view.getAllByRole('button');
  expect(cells.slice(0, 5).map(cell => flat(cell.props['style']).backgroundColor)).toEqual([
    colors.heat4,
    colors.heat3,
    colors.heat2,
    colors.heat1,
    colors.secondaryAccent,
  ]);
  const legend = byTestId(view, 'heat-legend-step').map(node => flat(node.props['style']).backgroundColor);
  expect(legend).toEqual([colors.secondaryAccent, colors.heat1, colors.heat2, colors.heat3, colors.heat4]);
});
