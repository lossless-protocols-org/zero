/**
 * PrimaryText's `token` (design audit 2026-12, D-A; B5 build spec §0, X15,
 * P4-C1). A token sets the size, the line height and the face by weight; an
 * explicit `weight` still wins. Bar and screen titles stop growing at 1.3×.
 * Without a token the old free `size` still works during the migration.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {PrimaryText} from '../../../../src/ui/atoms/PrimaryText';
import {FONTS, TITLE_FONT_CAP} from '../../../../src/ui/typeScale';
import {renderWithTheme} from '../../../harness/render';

const styleOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props['style']);

it('a token sets the size, the line height and the face of its weight', async () => {
  await renderWithTheme(<PrimaryText token="meta">Label</PrimaryText>);
  expect(styleOf('Label')).toMatchObject({fontSize: 13, lineHeight: 18, fontFamily: FONTS.regular});
});

it('each token draws in its own weight', async () => {
  await renderWithTheme(
    <>
      <PrimaryText token="hero">Hero</PrimaryText>
      <PrimaryText token="barTitle">Bar</PrimaryText>
      <PrimaryText token="micro">Tick</PrimaryText>
    </>,
  );
  expect(styleOf('Hero')).toMatchObject({fontSize: 32, lineHeight: 38, fontFamily: FONTS.bold});
  expect(styleOf('Bar')).toMatchObject({fontSize: 17, lineHeight: 22, fontFamily: FONTS.semibold});
  expect(styleOf('Tick')).toMatchObject({fontSize: 11, lineHeight: 14, fontFamily: FONTS.medium});
});

it('an explicit weight wins over the token’s', async () => {
  await renderWithTheme(
    <PrimaryText token="body" weight="semibold">
      Row title
    </PrimaryText>,
  );
  expect(styleOf('Row title')).toMatchObject({fontSize: 15, lineHeight: 20, fontFamily: FONTS.semibold});
});

it('bar and screen titles stop growing at 1.3×; body text keeps growing', async () => {
  await renderWithTheme(
    <>
      <PrimaryText token="barTitle">Bar</PrimaryText>
      <PrimaryText token="screenTitle">Screen</PrimaryText>
      <PrimaryText token="body">Body</PrimaryText>
    </>,
  );
  expect(screen.getByText('Bar').props['maxFontSizeMultiplier']).toBe(TITLE_FONT_CAP);
  expect(screen.getByText('Screen').props['maxFontSizeMultiplier']).toBe(TITLE_FONT_CAP);
  expect(screen.getByText('Body').props['maxFontSizeMultiplier']).toBeUndefined();
});

it('a caller’s own cap is kept', async () => {
  await renderWithTheme(
    <PrimaryText token="barTitle" maxFontSizeMultiplier={1.1}>
      Bar
    </PrimaryText>,
  );
  expect(screen.getByText('Bar').props['maxFontSizeMultiplier']).toBe(1.1);
});

// P4-C2: with no token and no weight, text is regular (it was medium).
it('without a token the old size still draws regular, with no line height set', async () => {
  await renderWithTheme(<PrimaryText size={12}>Legacy</PrimaryText>);
  const style = styleOf('Legacy');
  expect(style).toMatchObject({fontSize: 12, fontFamily: FONTS.regular});
  expect(style.lineHeight).toBeUndefined();
});

it('the number variant stays tabular with a token', async () => {
  await renderWithTheme(
    <PrimaryText token="meta" variant="number">
      12
    </PrimaryText>,
  );
  expect(styleOf('12').fontVariant).toEqual(['tabular-nums']);
});
