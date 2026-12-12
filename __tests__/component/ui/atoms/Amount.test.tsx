/**
 * Amount's `token` (design audit 2026-12, B5 build spec §0): by default a
 * figure is `body` in semibold; `hero` stays bold. A caller still passing an
 * old numeric `size` draws exactly as before until the sweep moves it.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {AMOUNT_FONT_CAP, Amount} from '../../../../src/ui/atoms/Amount';
import {FONTS} from '../../../../src/ui/typeScale';
import {renderWithTheme} from '../../../harness/render';

const styleOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props['style']);

it('is body, semibold, by default', async () => {
  await renderWithTheme(<Amount>₹130</Amount>);
  expect(styleOf('₹130')).toMatchObject({fontSize: 15, lineHeight: 20, fontFamily: FONTS.semibold});
});

it('a hero figure is bold; a meta one keeps semibold; an explicit weight wins', async () => {
  await renderWithTheme(
    <>
      <Amount token="hero">₹1</Amount>
      <Amount token="meta">₹2</Amount>
      <Amount token="meta" weight="regular">
        ₹3
      </Amount>
    </>,
  );
  expect(styleOf('₹1')).toMatchObject({fontSize: 32, lineHeight: 38, fontFamily: FONTS.bold});
  expect(styleOf('₹2')).toMatchObject({fontSize: 13, lineHeight: 18, fontFamily: FONTS.semibold});
  expect(styleOf('₹3')).toMatchObject({fontFamily: FONTS.regular});
});

it('an old numeric size draws as before: that size, no line height', async () => {
  await renderWithTheme(<Amount size={24}>₹9</Amount>);
  const style = styleOf('₹9');
  expect(style).toMatchObject({fontSize: 24, fontFamily: FONTS.semibold});
  expect(style.lineHeight).toBeUndefined();
});

it('stays one tabular line, capped at its own font scale', async () => {
  await renderWithTheme(<Amount token="hero">₹5</Amount>);
  const text = screen.getByText('₹5');
  expect(text.props['numberOfLines']).toBe(1);
  expect(text.props['maxFontSizeMultiplier']).toBe(AMOUNT_FONT_CAP);
  expect(styleOf('₹5').fontVariant).toEqual(['tabular-nums']);
});
