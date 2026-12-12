/**
 * One pill for an action under a figure or a row (design audit 2026-12, A3,
 * D4, D17): two local pills (36 high with no slop; 48 fixed) became one. It
 * is drawn at least 36 and grows with its text (no fixed height), reaches 48
 * to the touch with a slop up and down only, so side-by-side pills never
 * overlap, and has two tones: the screen's main action in ink, the rest quiet.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet, type Insets, type StyleProp, type ViewStyle} from 'react-native';
import {Pill} from '../../../../src/ui/atoms/Pill';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const flat = (style: unknown): ViewStyle => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop

it('is a named button that fires on press', async () => {
  const onPress = jest.fn();
  await renderWithTheme(<Pill label="Settle up" icon="check" tone="primary" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', {name: 'Settle up'}));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('is at least 36 drawn, grows with its text, and reaches 48 with a slop up and down only', async () => {
  await renderWithTheme(<Pill label="Move" tone="quiet" onPress={jest.fn()} />);
  const pill = screen.getByRole('button', {name: 'Move'});
  const style = flat(pill.props['style']);
  expect(style.minHeight).toBe(36);
  expect(style.height).toBeUndefined();
  expect(style.paddingVertical).toBeGreaterThan(0);
  const slop = pill.props['hitSlop'] as Insets; // Pressable passes its hitSlop to the host view
  expect(36 + (slop.top ?? 0) + (slop.bottom ?? 0)).toBeGreaterThanOrEqual(48);
  expect(slop.left).toBeUndefined();
  expect(slop.right).toBeUndefined();
});

it('primary is an ink fill with its label on ink; quiet is the control fill', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <>
      <Pill label="Check balance" tone="primary" onPress={jest.fn()} />
      <Pill label="Move" tone="quiet" onPress={jest.fn()} />
    </>,
  );
  expect(flat(screen.getByRole('button', {name: 'Check balance'}).props['style']).backgroundColor).toBe(
    colors.primaryText,
  );
  expect(screen.getByText('Check balance')).toHaveStyle({color: colors.onInk});
  expect(flat(screen.getByRole('button', {name: 'Move'}).props['style']).backgroundColor).toBe(colors.controlFill);
  expect(screen.getByText('Move')).toHaveStyle({color: colors.primaryText});
});
