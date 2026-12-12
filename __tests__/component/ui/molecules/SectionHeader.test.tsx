/**
 * One section heading (design audit 2026-12, X14, P4-C3, NEW-14; B5 build
 * spec §3; D-A "SectionHeader 13 semibold"). Seven heading styles at 11 and
 * 12, green, orange or grey, uppercase by transform or by the strings, become
 * one: 13 semibold in secondaryText, sentence case as written, a header to
 * screen readers, 24 above and 8 below.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type TextStyle, type ViewStyle} from 'react-native';
import {SectionHeader} from '../../../../src/ui/molecules/SectionHeader';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const flat = (style: unknown): TextStyle & ViewStyle => StyleSheet.flatten(style as StyleProp<TextStyle>) ?? {}; // a host style prop

it('is a 13 semibold header in secondaryText, as written, with no transform or spacing', async () => {
  const colors = await themeColors();
  await renderWithTheme(<SectionHeader title="Needs you" />);
  const heading = screen.getByRole('header', {name: 'Needs you'});
  const style = flat(heading.props['style']);
  expect(style.fontSize).toBe(13);
  expect(style.fontFamily).toBe('GoogleSansCode-SemiBold');
  expect(style.color).toBe(colors.secondaryText);
  expect(style.textTransform).toBeUndefined();
  expect(style.letterSpacing).toBeUndefined();
  expect(screen.getByText('Needs you')).toBeTruthy();
});

// Owner walk 2026-12-12: 24 above became 16 (Home, Money and Debts lists were too airy).
it('sits 16 below what is above it and 8 above its rows', async () => {
  await renderWithTheme(<SectionHeader title="Bank" testID="heading" />);
  const box = flat(screen.getByTestId('heading').props['style']);
  expect(box.marginTop).toBe(16);
  expect(box.marginBottom).toBe(8);
});

it('shows a trailing figure in its own colour, and the attention tone in amber', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <SectionHeader title="1 needs you" trailing="₹4,000" trailingColor="#123456" tone="attention" />,
  );
  expect(flat(screen.getByText('1 needs you').props['style']).color).toBe(colors.attention);
  expect(flat(screen.getByText('₹4,000').props['style']).color).toBe('#123456');
});

it('is a 48 tall pressable row with a chevron when it opens something', async () => {
  const onPress = jest.fn();
  await renderWithTheme(<SectionHeader title="Coming up" onPress={onPress} testID="heading" />);
  const row = screen.getByRole('button', {name: 'Coming up'});
  const box = flat(screen.getByTestId('heading').props['style']);
  expect(box.minHeight).toBe(48);
  // Owner walk 2026-12-12 (home r1): the 48 box packed its line at the top (flexWrap), leaving 30 of
  // empty box plus 8 under a day's header. The line is centred and the margins fold into the box:
  // about 15 of box above the words (as a plain heading's 16), about 15 below, nothing more.
  expect(box.alignContent).toBe('center');
  expect(box.marginTop).toBe(0);
  expect(box.marginBottom).toBe(0);
  expect(screen.getByTestId('heading-chevron', {includeHiddenElements: true})).toBeTruthy();
  await fireEvent.press(row);
  expect(onPress).toHaveBeenCalledTimes(1);
});

// F57 (manual-2026-12, A-017): the rows were spread with space-between, so on a pressable heading
// the figure floated mid-row, between the title and the chevron. The title takes the free room now.
it('keeps the trailing figure beside the chevron on a pressable heading', async () => {
  await renderWithTheme(
    <SectionHeader title="Monthly budget" trailing="₹3,000" onPress={jest.fn()} testID="heading" />,
  );
  const box = flat(screen.getByTestId('heading').props['style']);
  expect(box.justifyContent).not.toBe('space-between');
  expect(flat(screen.getByText('Monthly budget').props['style']).flexGrow).toBe(1);
});

// Coming up round 2 (owner walk 2026-12-12): a heading that folds its section ("Before 1 Jan",
// "Everything that repeats") says whether it is open, as the hand-made fold toggles it replaced did.
it('says whether the section it folds is open', async () => {
  const onPress = jest.fn();
  const {rerender} = await renderWithTheme(<SectionHeader title="Before 1 Jan" onPress={onPress} expanded />);
  expect(screen.getByRole('button', {name: 'Before 1 Jan'}).props['accessibilityState']).toEqual({expanded: true});
  await rerender(<SectionHeader title="Before 1 Jan" onPress={onPress} expanded={false} />);
  expect(screen.getByRole('button', {name: 'Before 1 Jan'}).props['accessibilityState']).toEqual({expanded: false});
});

it('says nothing about folding when the heading only opens something', async () => {
  await renderWithTheme(<SectionHeader title="Coming up" onPress={jest.fn()} />);
  const state = screen.getByRole('button', {name: 'Coming up'}).props['accessibilityState'] as {expanded?: boolean}; // the host's state prop
  expect(state?.expanded).toBeUndefined();
});
