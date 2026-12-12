/**
 * One switch row (design audit 2026-12, X8, A19). Four switch drawings,
 * three of them native Switches with an off track invisible in light mode
 * (1.01:1) and a teal Android thumb, and a 27 dp target. The row is now the
 * control: a switch to screen readers with its checked state, the whole row
 * toggles, and the drawn switch shows the state in `positive` when on.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {ToggleRow} from '../../../../src/ui/molecules/ToggleRow';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

it('is a switch with its checked state, and a press anywhere on the row flips it', async () => {
  const onValueChange = jest.fn();
  await renderWithTheme(
    <ToggleRow title="Swipe to edit" subtitle="Or hold a row" value={false} onValueChange={onValueChange} testID="t" />,
  );
  const row = screen.getByRole('switch', {name: 'Swipe to edit, Or hold a row'});
  expect(row.props['accessibilityState']).toEqual(expect.objectContaining({checked: false}));
  await fireEvent.press(row);
  expect(onValueChange).toHaveBeenCalledWith(true);
});

it('says checked when on, and draws the on track in positive', async () => {
  const colors = await themeColors();
  const onValueChange = jest.fn();
  await renderWithTheme(<ToggleRow title="Calculator" value onValueChange={onValueChange} />);
  const row = screen.getByRole('switch', {name: 'Calculator'});
  expect(row.props['accessibilityState']).toEqual(expect.objectContaining({checked: true}));
  const track = screen.getByTestId('toggle-on', {includeHiddenElements: true});
  expect(flat(track.props['style']).backgroundColor).toBe(colors.positive);
  await fireEvent.press(row);
  expect(onValueChange).toHaveBeenCalledWith(false);
});

it('does nothing when disabled, and says so', async () => {
  const onValueChange = jest.fn();
  await renderWithTheme(<ToggleRow title="Default" value={false} disabled onValueChange={onValueChange} />);
  const row = screen.getByRole('switch', {name: 'Default'});
  expect(row.props['accessibilityState']).toEqual(expect.objectContaining({disabled: true}));
  await fireEvent.press(row);
  expect(onValueChange).not.toHaveBeenCalled();
});

it('is at least 52 tall (owner walk 2026-12-12: was 56): the whole row is the target', async () => {
  await renderWithTheme(<ToggleRow title="Has a balance" value={false} onValueChange={jest.fn()} testID="t" />);
  expect(flat(screen.getByTestId('t-body').props['style']).minHeight).toBe(52);
});

// F164 (manual-2026-12): 'A person' cut its hint to "Anyone you owe or who owes you: a frie…".
it('lets the hint under a switch wrap', async () => {
  const hint = 'Anyone you owe or who owes you: a friend, a shop, a savings group.';
  await renderWithTheme(<ToggleRow title="A person" subtitle={hint} value={false} onValueChange={jest.fn()} />);
  expect(screen.getByText(hint).props['numberOfLines']).not.toBe(1);
});
