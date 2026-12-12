/**
 * C3, C7 (design audit 2026-12): a category row was 60 tall (py12 around a
 * 36 tile) with its own 0.094 tile. It is the shared Row now (X13): 56
 * minimum, and the Row's one tile in the category's colour. C8: a colour
 * the palette dropped, stored before, still draws as it was.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {CategoryRow} from '../../../../../src/features/categories/components/CategoryRow';
import {renderWithTheme, themeColors} from '../../../../harness/render';
import type {ThemeColors} from '../../../../../src/ui/hooks/useThemeColors';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
// The swipe gesture is not under test: the row is its content.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => ({
  SwipeableRow: ({children}: {children: React.ReactNode}) => children,
}));

const renderRow = (colors: ThemeColors, color: string) =>
  renderWithTheme(
    <CategoryRow
      category={{
        id: 'c1',
        name: 'Tiffin',
        kind: 'expense',
        categoryStatus: true,
        userId: 'u1',
        icon: 'utensils',
        color,
        sortOrder: 0,
      }}
      colors={colors}
      onEdit={jest.fn()}
      onMove={jest.fn()}
      isFirst
      isLast
      openSwipeableRef={{current: null}}
    />,
  );

it('C7 is a 52 row (owner walk 2026-12-12: was 56), and C3 its tile is the Row’s one tile in the category’s colour', async () => {
  const colors = await themeColors();
  await renderRow(colors, '#3D9960');
  expect(StyleSheet.flatten(screen.getByTestId('row-body').props['style']).minHeight).toBe(52);
  expect(StyleSheet.flatten(screen.getByTestId('row-tile').props['style'])).toMatchObject({
    width: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(61, 153, 96, 0.12)',
  });
});

it('C8 a stored colour the palette dropped (#409090) still draws as it was', async () => {
  const colors = await themeColors();
  await renderRow(colors, '#409090');
  expect(StyleSheet.flatten(screen.getByTestId('row-tile').props['style']).backgroundColor).toBe(
    'rgba(64, 144, 144, 0.12)',
  );
});
