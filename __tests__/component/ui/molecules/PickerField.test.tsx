/**
 * PickerField (design audit 2026-12, X28): the one "tap to choose" field,
 * in place of Move's and Settle's `PickLine` (fixed 45 tall, clipped at large
 * text) and the rule form's filled `accountField`. A FieldFrame 56 tall: the
 * label over the value, a chevron at its end, an optional leading tile; one
 * button named "label, value".
 */
import React from 'react';
import {StyleSheet, Text} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {PickerField} from '../../../../src/ui/molecules/PickerField';
import {renderWithTheme, themeColors} from '../../../harness/render';

it('is one button named by its label and value, at least 56 tall, on the field frame', async () => {
  const colors = await themeColors();
  const onPress = jest.fn();
  await renderWithTheme(<PickerField label="From" value="HDFC" onPress={onPress} testID="from" />);
  const button = screen.getByRole('button', {name: 'From, HDFC'});
  expect(StyleSheet.flatten(button.props['style'])).toMatchObject({
    minHeight: 56,
    borderWidth: 1.5,
    borderRadius: 12,
    borderColor: colors.inputBorder,
  });
  await fireEvent.press(button);
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('shows the label and the value, with a chevron when it can be changed', async () => {
  await renderWithTheme(<PickerField label="To" value="Amex" onPress={jest.fn()} />);
  expect(screen.getByText('To')).toBeTruthy();
  expect(screen.getByText('Amex')).toBeTruthy();
  expect(screen.getByTestId('picker-chevron')).toBeTruthy();
});

it('without onPress it says it is disabled and has no chevron', async () => {
  await renderWithTheme(<PickerField label="From" value="Cash" />);
  expect(screen.getByRole('button', {name: 'From, Cash'})).toBeDisabled();
  expect(screen.queryByTestId('picker-chevron')).toBeNull();
});

it('draws a leading tile inside the button', async () => {
  await renderWithTheme(<PickerField label="Account" value="HDFC" onPress={jest.fn()} leading={<Text>tile</Text>} />);
  expect(screen.getByRole('button', {name: 'Account, HDFC'})).toContainElement(
    screen.getByText('tile', {includeHiddenElements: true}),
  );
});

// F145 (A-103, I-089): at large text "Bank A · ₹1,09,000.00" was cut to "Bank A · ₹1,09,000.0…".
it('wraps a long value instead of cutting it', async () => {
  await renderWithTheme(<PickerField label="From" value="Bank A · ₹1,09,000.00" onPress={jest.fn()} />);
  expect(screen.getByText('Bank A · ₹1,09,000.00').props['numberOfLines']).toBeUndefined();
  expect(screen.getByText('From').props['numberOfLines']).toBeUndefined();
});

// A11Y-009 (F145 rest): wrapped, "Bank A · ₹47,620.01" broke inside the figure at the largest text
// ("₹47,620.0" / "1"), which reads as another amount. The balance is a line of its own, kept whole as
// every figure is (Amount: one line, grown at most 1.6×); the name still wraps. Spoken as before.
it('keeps a balance whole on a line of its own under the name', async () => {
  await renderWithTheme(<PickerField label="From" value="Bank A" detail="₹47,620.01" onPress={jest.fn()} />);
  const figure = screen.getByText('₹47,620.01');
  expect(figure.props['numberOfLines']).toBe(1);
  expect(figure.props['adjustsFontSizeToFit']).toBe(true);
  expect(figure.props['maxFontSizeMultiplier']).toBe(1.6);
  expect(screen.getByText('Bank A').props['numberOfLines']).toBeUndefined();
  expect(screen.getByRole('button', {name: 'From, Bank A · ₹47,620.01'})).toBeTruthy();
});
