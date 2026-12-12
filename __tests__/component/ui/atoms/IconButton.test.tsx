/**
 * IconButton (design audit 2026-12, D-A; B5 build spec §4): one 48 × 48
 * target with a 24 glyph and no hitSlop (the box is the target), a required
 * spoken label, and a disabled or busy state that says so and never fires.
 * Adoption (AppBar, PeriodTitle, sheet close …) is Phase 3.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {IconButton} from '../../../../src/ui/atoms/IconButton';
import {renderWithTheme, themeColors} from '../../../harness/render';

it('is a 48 box named for screen readers, with no hitSlop', async () => {
  await renderWithTheme(<IconButton icon="settings-2" accessibilityLabel="Settings" onPress={jest.fn()} />);
  const button = screen.getByRole('button', {name: 'Settings'});
  expect(StyleSheet.flatten(button.props['style'])).toMatchObject({width: 48, height: 48});
  expect(button.props['hitSlop']).toBeUndefined();
});

it('fires once per press', async () => {
  const onPress = jest.fn();
  await renderWithTheme(<IconButton icon="settings-2" accessibilityLabel="Settings" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', {name: 'Settings'}));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('a disabled button says so and does not fire', async () => {
  const onPress = jest.fn();
  await renderWithTheme(<IconButton icon="share-2" accessibilityLabel="Share" disabled onPress={onPress} />);
  const button = screen.getByRole('button', {name: 'Share'});
  expect(button).toBeDisabled();
  await fireEvent.press(button);
  expect(onPress).not.toHaveBeenCalled();
});

it('a busy button says it is busy, shows a spinner in place of the glyph and does not fire', async () => {
  const onPress = jest.fn();
  await renderWithTheme(<IconButton icon="share-2" accessibilityLabel="Share" busy onPress={onPress} />);
  const button = screen.getByRole('button', {name: 'Share'});
  expect(button.props['accessibilityState']).toMatchObject({busy: true, disabled: true});
  expect(screen.getByTestId('icon-button-busy')).toBeTruthy();
  await fireEvent.press(button);
  expect(onPress).not.toHaveBeenCalled();
});

it('draws its glyph in ink unless told a colour', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <>
      <IconButton icon="settings-2" accessibilityLabel="Ink" onPress={jest.fn()} />
      <IconButton icon="trash-2" accessibilityLabel="Remove" color={colors.danger} onPress={jest.fn()} />
    </>,
  );
  // The glyph is a lucide Svg (the button's one child): its stroke is the colour it paints with.
  const strokeOf = (name: string): unknown => {
    const [glyph] = screen.getByRole('button', {name}).children;
    return typeof glyph === 'object' ? glyph?.props['stroke'] : undefined;
  };
  expect(strokeOf('Ink')).toBe(colors.primaryText);
  expect(strokeOf('Remove')).toBe(colors.danger);
});

it('cannot be written without a label', () => {
  // @ts-expect-error accessibilityLabel is required: an icon alone reads as nothing.
  const element = <IconButton icon="settings-2" onPress={jest.fn()} />;
  expect(element).toBeTruthy();
});

it('carries a hint when the label alone does not say enough (HintDisclosure keeps its text there)', async () => {
  await renderWithTheme(
    <IconButton
      icon="info"
      accessibilityLabel="Not new money?"
      accessibilityHint="A refund goes back"
      onPress={jest.fn()}
    />,
  );
  expect(screen.getByRole('button', {name: 'Not new money?'}).props['accessibilityHint']).toBe('A refund goes back');
});
