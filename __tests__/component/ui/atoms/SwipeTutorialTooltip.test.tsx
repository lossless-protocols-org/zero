/**
 * Found on the Moto in the 2.7.1 gate pass: the swipe tutorial's "Got it" was
 * a 24 dp-tall target with no role — M30 missed it. It reads as a button, and
 * its own box is 48 (F77, manual-2026-12: a slop is not measured).
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {SwipeTutorialTooltip} from '../../../../src/ui/atoms/SwipeTutorialTooltip';
import {renderWithTheme, themeColors} from '../../../harness/render';
import {StyleSheet} from 'react-native';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

// F77 (manual-2026-12, I-009): the slop does not count to VoiceOver, which measured "Got it" at 71 × 28.
it('"Got it" is a labelled button whose own box is at least 48 by 48', async () => {
  const onDismiss = jest.fn();
  await renderWithTheme(<SwipeTutorialTooltip onDismiss={onDismiss} />);
  const button = screen.getByRole('button');
  expect(StyleSheet.flatten(button.props['style'])).toMatchObject({minHeight: 48, minWidth: 48});
  await fireEvent.press(button);
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

// H9 (design audit 2026-12): the tip was a filled green card with an inverted green pill, louder
// than the month above it. It is a quiet surface now: the container fill, a 1 px outline, ink
// text and icon, and "Got it" as an ink text button, as the other tips are.
it('H9 is a quiet tip: container fill, 1 px outline, ink words, "Got it" in ink with no fill', async () => {
  const colors = await themeColors();
  await renderWithTheme(<SwipeTutorialTooltip onDismiss={jest.fn()} />);
  const card = StyleSheet.flatten(screen.getByTestId('swipe-tutorial').props['style']);
  expect(card).toMatchObject({backgroundColor: colors.containerColor, borderWidth: 1, borderColor: colors.inputBorder});
  expect(StyleSheet.flatten(screen.getByText('tutorial.swipeHint').props['style']).color).toBe(colors.primaryText);
  expect(StyleSheet.flatten(screen.getByText('tutorial.gotIt').props['style']).color).toBe(colors.primaryText);
  expect(StyleSheet.flatten(screen.getByRole('button').props['style']).backgroundColor).toBeUndefined();
});
