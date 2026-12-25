/**
 * A count with Fewer and More (CU1, design audit 2026-12): the rule form's
 * "every N" was two outline buttons as wide as their glyph ("−", "+"), the
 * "−" looked live at 1, and a screen reader heard "minus". One group a screen
 * reader adjusts, two 48 × 48 buttons named in words, each disabled at its
 * bound.
 *
 * manual-2026-12 F135: TalkBack read the count twice ("Every month, Every
 * month"): Android joins the label and the value's text into one
 * description, and both were the same words.
 */
import React from 'react';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {Stepper} from '../../../../src/ui/atoms/Stepper';
import {renderWithTheme} from '../../../harness/render';

const stepper = (value: number, onChange = jest.fn()) => (
  <Stepper
    value={value}
    min={1}
    max={5}
    onChange={onChange}
    label="Every 2 months"
    fewerLabel="Fewer months"
    moreLabel="More months"
  />
);

it('shows the count between Fewer and More, each a 48 box, and steps by one', async () => {
  const onChange = jest.fn();
  await renderWithTheme(stepper(2, onChange));
  expect(screen.getByText('2')).toBeTruthy();
  for (const name of ['Fewer months', 'More months']) {
    const button = screen.getByLabelText(name);
    expect(StyleSheet.flatten(button.props['style'] as StyleProp<ViewStyle>)).toMatchObject({width: 48, height: 48}); // a host style prop
  }
  await fireEvent.press(screen.getByLabelText('More months'));
  expect(onChange).toHaveBeenLastCalledWith(3);
  await fireEvent.press(screen.getByLabelText('Fewer months'));
  expect(onChange).toHaveBeenLastCalledWith(1);
});

it('at its bounds the button that would pass it is disabled and does nothing', async () => {
  const onChange = jest.fn();
  const {rerender} = await renderWithTheme(stepper(1, onChange));
  expect(screen.getByLabelText('Fewer months')).toBeDisabled();
  expect(screen.getByLabelText('More months')).not.toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Fewer months'));
  expect(onChange).not.toHaveBeenCalled();
  await rerender(stepper(5, onChange));
  expect(screen.getByLabelText('More months')).toBeDisabled();
});

it('is one adjustable group for a screen reader, with its value and bounds, and the actions step it', async () => {
  const onChange = jest.fn();
  await renderWithTheme(stepper(2, onChange));
  const group = screen.getByRole('adjustable');
  expect(group.props['accessibilityRole']).toBe('adjustable');
  expect(group.props['accessibilityValue']).toEqual({min: 1, max: 5, now: 2, text: 'Every 2 months'});
  await fireEvent(group, 'accessibilityAction', {nativeEvent: {actionName: 'increment'}});
  expect(onChange).toHaveBeenLastCalledWith(3);
  await fireEvent(group, 'accessibilityAction', {nativeEvent: {actionName: 'decrement'}});
  expect(onChange).toHaveBeenLastCalledWith(1);
});

it('a screen reader cannot step past a bound', async () => {
  const onChange = jest.fn();
  await renderWithTheme(stepper(5, onChange));
  await fireEvent(screen.getByRole('adjustable'), 'accessibilityAction', {
    nativeEvent: {actionName: 'increment'},
  });
  expect(onChange).not.toHaveBeenCalled();
});

it('announces the stepper value once', async () => {
  await renderWithTheme(stepper(2));
  const group = screen.getByRole('adjustable');
  // What TalkBack reads: the label and the value's text, joined (RN BaseViewManager); VoiceOver reads both too.
  const value = group.props['accessibilityValue'] as {text?: string}; // the host prop RN passes through
  const spoken = [group.props['accessibilityLabel'] as string | undefined, value.text].filter(Boolean);
  expect(spoken).toEqual(['Every 2 months']);
});
