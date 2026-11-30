/** The Repeat line and card of the add form (boards a-add, a-add-repeat): drawn from the state it is given. */
import React from 'react';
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
  toggleEnd: jest.fn(),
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

it('open, offers the four choices and says what a repeat is; a tap on the sentence sets an end', async () => {
  const repeat = state({open: true, choice: 'monthly', cadence: 'monthly', next: '2026-12-22', repeats: true});
  await renderWithTheme(<RepeatPicker repeat={repeat} />);
  expect(screen.getByRole('radio', {name: 'transaction.repeatMonth', checked: true})).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', {name: 'transaction.repeatYear'}));
  expect(repeat.setChoice).toHaveBeenCalledWith('yearly');
  expect(screen.getByTestId('repeat-ends')).toHaveTextContent('transaction.repeatNext transaction.repeatEndsNever');
  await fireEvent.press(screen.getByTestId('repeat-ends'));
  expect(repeat.toggleEnd).toHaveBeenCalledTimes(1);
});
