/** The Repeat line and card of the add form (boards a-add, a-add-repeat): drawn from the state it is given. */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {RepeatPicker} from '../../../../src/ui/molecules/RepeatPicker';
import type {RepeatState} from '../../../../src/ui/hooks/useRepeat';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const state = (more: Partial<RepeatState>): RepeatState => ({
  shown: true,
  open: false,
  setOpen: jest.fn(),
  choice: 'never',
  setChoice: jest.fn(),
  cadence: null,
  endDate: null,
  pickEnd: jest.fn(),
  summary: 'transaction.repeatNever',
  short: 'transaction.repeatNever',
  next: null,
  repeats: false,
  ...more,
});

it('is nothing without Pro', async () => {
  await renderWithTheme(<RepeatPicker repeat={state({shown: false})} />);
  expect(screen.queryByText('transaction.repeatLabel')).toBeNull();
});

it('is a quiet line until tapped', async () => {
  const repeat = state({});
  await renderWithTheme(<RepeatPicker repeat={repeat} />);
  await fireEvent.press(screen.getByTestId('repeat-line'));
  expect(repeat.setOpen).toHaveBeenCalledWith(true);
});

it('open, offers the four choices as 48 dp chips and says what a repeat is (F21)', async () => {
  const repeat = state({open: true, choice: 'monthly', cadence: 'monthly', next: '2026-12-22', repeats: true});
  await renderWithTheme(<RepeatPicker repeat={repeat} />);
  const month = screen.getByRole('radio', {name: 'transaction.repeatMonth', checked: true});
  // F21: 40 to look at and growing with the text, 48 to touch (ChoiceChips, X12).
  const style = StyleSheet.flatten(month.props['style']);
  expect(style.minHeight).toBe(40);
  expect(style.height).toBeUndefined();
  const slop = month.props['hitSlop'] as {top: number; bottom: number}; // ChoiceChips sets top and bottom
  expect(style.minHeight + slop.top + slop.bottom).toBeGreaterThanOrEqual(48);
  await fireEvent.press(screen.getByRole('radio', {name: 'transaction.repeatYear'}));
  expect(repeat.setChoice).toHaveBeenCalledWith('yearly');
  expect(screen.getByText(/^transaction\.repeatNext/)).toBeTruthy();
});

// B103: a back-dated repeat whose end day has passed has no day to come: no "Next on ." with a blank day.
it('says nothing about a next day when there is none', async () => {
  const repeat = state({open: true, choice: 'weekly', cadence: 'weekly', next: null, endDate: '2026-12-06'});
  await renderWithTheme(<RepeatPicker repeat={repeat} />);
  expect(screen.queryByText(/^transaction\.repeatNext/)).toBeNull();
  expect(screen.getByTestId('repeat-ends')).toBeTruthy();
});

it('F18: Ends is a row, "Never ›" until a day is set; tapping it picks the end', async () => {
  const repeat = state({open: true, choice: 'monthly', cadence: 'monthly', next: '2026-12-22', repeats: true});
  await renderWithTheme(<RepeatPicker repeat={repeat} />);
  const ends = screen.getByTestId('repeat-ends');
  expect(ends).toHaveProp('accessibilityLabel', 'transaction.endsLabel, transaction.endsNever');
  await fireEvent.press(ends);
  expect(repeat.pickEnd).toHaveBeenCalledTimes(1);
});

it('F18: with an end day, the Ends row shows it', async () => {
  const repeat = state({
    open: true,
    choice: 'monthly',
    cadence: 'monthly',
    next: '2026-12-22',
    endDate: '2027-03-01',
    repeats: true,
  });
  await renderWithTheme(<RepeatPicker repeat={repeat} />);
  expect(screen.getByTestId('repeat-ends').props['accessibilityLabel']).toMatch(/^transaction\.endsLabel, .*2027/);
});
