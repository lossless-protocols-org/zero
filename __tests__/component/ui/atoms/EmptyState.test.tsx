/**
 * One empty state (design audit 2026-12, P4-C7; B5). Coming up built its own
 * title, body and button, Account said one plain sentence, Money drew
 * nothing, and the shared one was a 22 glyph in a 50 circle with a `meta`
 * line placed 30% down the screen. Now: a 32 glyph, one `body` sentence and
 * an optional action button, at a fixed distance from what is above it.
 * BK5: "all clear" (Diagnostics with no errors) is a shield, not a chart.
 */
import React from 'react';
import {StyleSheet, type StyleProp, type TextStyle, type ViewStyle} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {EmptyState} from '../../../../src/ui/atoms/EmptyState';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/atoms/Icons', () => {
  const {View} = require('react-native');
  return {Icon: ({name, size}: {name: string; size: number}) => <View testID={`icon-${name}`} size={size} />};
});

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

it('is a 32 glyph and one body sentence, with no percentage offset', async () => {
  const colors = await themeColors();
  await renderWithTheme(<EmptyState colors={colors} type="Recurring" message="Nothing repeats yet." />);
  const glyph = screen.getByTestId('empty-state-glyph', {includeHiddenElements: true});
  expect(glyph.props['size'] ?? flat(glyph.props['style']).width).toBe(32);
  const sentence = screen.getByText('Nothing repeats yet.');
  expect(StyleSheet.flatten(sentence.props['style'] as StyleProp<TextStyle>)?.fontSize).toBe(15); // a Text's style prop
  const box = screen.getByTestId('empty-state');
  expect(typeof flat(box.props['style']).marginTop).toBe('number');
});

it('offers one action button that does what it says', async () => {
  const colors = await themeColors();
  const onPress = jest.fn();
  await renderWithTheme(
    <EmptyState colors={colors} type="Accounts" message="No accounts yet." action={{label: 'Add account', onPress}} />,
  );
  await fireEvent.press(screen.getByRole('button', {name: 'Add account'}));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('has no button when there is nothing to do', async () => {
  const colors = await themeColors();
  await renderWithTheme(<EmptyState colors={colors} type="Transactions" />);
  expect(screen.getByText('emptyState.transactions')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it('BK5: all clear is a shield', async () => {
  const colors = await themeColors();
  await renderWithTheme(<EmptyState colors={colors} type="AllClear" message="No errors." />);
  expect(screen.getByTestId('icon-shield-check', {includeHiddenElements: true})).toBeTruthy();
  expect(screen.getByText('No errors.')).toBeTruthy();
});

// F94 (I-008): lucide's receipt glyph carries a dollar sign, wrong in every other currency.
it('uses a currency-neutral icon for empty transactions', async () => {
  const colors = await themeColors();
  await renderWithTheme(<EmptyState colors={colors} type="Transactions" />);
  expect(screen.queryByTestId('icon-receipt', {includeHiddenElements: true})).toBeNull();
  expect(screen.getByTestId('icon-notebook', {includeHiddenElements: true})).toBeTruthy();
});
