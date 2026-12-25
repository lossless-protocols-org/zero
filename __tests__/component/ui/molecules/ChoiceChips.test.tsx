/**
 * One choice of many, as chips (design audit 2026-12, X12): a radio group
 * to screen readers, the chosen chip in the one selected pair (`primaryText`
 * fill, `onInk` label), the others on `controlFill`, each 40 tall with a 48 hit box.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type TextStyle, type ViewStyle} from 'react-native';
import {ChoiceChips} from '../../../../src/ui/molecules/ChoiceChips';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

const choices = [
  {key: 'weekly', label: 'Weekly'},
  {key: 'monthly', label: 'Monthly'},
  {key: 'yearly', label: 'Yearly'},
] as const;

it('is a radio group whose chosen chip is checked and drawn in the selected pair', async () => {
  const colors = await themeColors();
  await renderWithTheme(<ChoiceChips choices={choices} value="monthly" onChange={jest.fn()} />);
  expect(screen.root?.props['accessibilityRole']).toBe('radiogroup');
  const chosen = screen.getByRole('radio', {name: 'Monthly', checked: true});
  expect(flat(chosen.props['style']).backgroundColor).toBe(colors.primaryText);
  const label = StyleSheet.flatten(screen.getByText('Monthly').props['style'] as StyleProp<TextStyle>); // a Text's style prop
  expect(label?.color).toBe(colors.onInk);
  const other = screen.getByRole('radio', {name: 'Weekly', checked: false});
  expect(flat(other.props['style']).backgroundColor).toBe(colors.controlFill);
});

it('is 40 tall with a 48 hit box, and a press picks that chip', async () => {
  const onChange = jest.fn();
  await renderWithTheme(<ChoiceChips choices={choices} value="monthly" onChange={onChange} />);
  const yearly = screen.getByRole('radio', {name: 'Yearly'});
  expect(flat(yearly.props['style']).minHeight).toBe(40);
  expect(yearly.props['hitSlop']).toEqual({top: 4, bottom: 4});
  await fireEvent.press(yearly);
  expect(onChange).toHaveBeenCalledWith('yearly');
});
