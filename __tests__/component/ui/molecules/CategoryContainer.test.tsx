/**
 * The category chips (the rule form, the add forms, the budget sheet).
 * manual-2026-12 I-455 (RULE-019, F78): at the largest text "Utilities" was cut to "Utilit…" with a
 * third of the row free: the 220 cap and the one-line name meant for 40-character names at the usual
 * sizes. At large text the chip may take the whole row and its name wraps at a space; the text is never
 * shrunk (type scale at 4/4).
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type TextStyle} from 'react-native';
import {CategoryContainer} from '../../../../src/ui/molecules/CategoryContainer';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const mockWindow = {width: 390, height: 844, scale: 3, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
beforeEach(() => {
  mockWindow.fontScale = 1;
});

const flat = (style: unknown): TextStyle => StyleSheet.flatten(style as StyleProp<TextStyle>) ?? {}; // a host style prop

const categories = [
  {id: 'c1', name: 'Food', icon: 'utensils', color: '#f00'},
  {id: 'c2', name: 'Utilities', icon: 'zap', color: '#0f0'},
];

const draw = async () =>
  renderWithTheme(
    <CategoryContainer
      categories={categories}
      colors={await themeColors()}
      toggleCategorySelection={jest.fn()}
      selectedCategories={[]}
    />,
  );

it('keeps a chip to one line under its cap at the usual sizes, so a 40-character name cannot push the row off', async () => {
  await draw();
  const name = screen.getByText('defaultCategories.utilities');
  expect(name.props['numberOfLines']).toBe(1);
  expect(flat(name.props['style']).maxWidth).toBe(220);
});

it('lets the chip take the row and wrap its name at a space at the largest text, never cut', async () => {
  mockWindow.fontScale = 3.1;
  await draw();
  const name = screen.getByText('defaultCategories.utilities');
  expect(name.props['numberOfLines']).toBeUndefined();
  expect(flat(name.props['style']).maxWidth).not.toBe(220);
  expect(flat(name.props['style']).flexShrink).toBe(1);
  expect(flat(screen.getByRole('button', {name: 'defaultCategories.utilities'}).props['style']).maxWidth).toBe('100%');
});
