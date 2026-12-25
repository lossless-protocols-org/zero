/**
 * The Welcome pager (design audit 2026-12). O2: words only; the three
 * pictures had fixed dark fills that vanished in dark mode. NEW-13: an
 * inactive dot is drawn in `inputBorder`, a non-text indicator at 3:1 or
 * more on the page in both themes (scripts/contrast-check.mjs pins the pair).
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {Carousel} from '../../../../../src/features/onboarding/components/Carousel';
import {renderWithTheme, themeColors} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

it('each slide is a title and a line', async () => {
  await renderWithTheme(<Carousel />);
  expect(screen.getByText('carousel.slide1Title')).toBeTruthy();
  expect(screen.getByText('carousel.slide1Subtitle')).toBeTruthy();
});

it('one ink dot for the slide shown; the others in inputBorder', async () => {
  const colors = await themeColors();
  await renderWithTheme(<Carousel />);
  expect(StyleSheet.flatten(screen.getByTestId('carousel-dot-active').props['style'])).toEqual(
    expect.objectContaining({backgroundColor: colors.primaryText}),
  );
  const inactive = screen.getAllByTestId('carousel-dot');
  expect(inactive).toHaveLength(2);
  for (const dot of inactive) {
    expect(StyleSheet.flatten(dot.props['style'])).toEqual(
      expect.objectContaining({backgroundColor: colors.inputBorder}),
    );
  }
});
