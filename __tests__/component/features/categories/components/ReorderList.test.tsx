/**
 * C3 (design audit 2026-12): the reorder list drew its own category tile (the
 * colour at 0.094, glyph 18). It is the Row's one tile now (B1 §E, X13): 36,
 * radius 10, the colour at 0.12 behind a 20 glyph in it; no colour → the text colour.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {ReorderList} from '../../../../../src/features/categories/components/ReorderList';
import {renderWithTheme, themeColors} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

const mockWindow = {width: 390, height: 844, scale: 3, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
beforeEach(() => {
  mockWindow.fontScale = 1;
});

it('C3 draws each category on the Row’s one tile', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <GestureHandlerRootView>
      <ReorderList
        items={[
          {id: 'a', label: 'Food', icon: 'pizza', color: '#3D9960'},
          {id: 'b', label: 'Fuel', icon: 'fuel'},
        ]}
        colors={colors}
        onReorder={jest.fn()}
      />
    </GestureHandlerRootView>,
  );
  const tiles = screen.getAllByTestId('row-tile').map(tile => StyleSheet.flatten(tile.props['style']));
  expect(tiles).toHaveLength(2);
  expect(tiles[0]).toMatchObject({width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(61, 153, 96, 0.12)'});
  expect(tiles[1]?.backgroundColor).toMatch(/^rgba\(/);
});

// F78 rest (I-042, CAT-030): at the largest text a name was cut to one line ("S."). The text is
// never shrunk (type scale at 4/4): every row grows to hold three lines, and the name wraps there.
it('wraps a long name over the taller rows it gets at the largest text size', async () => {
  mockWindow.fontScale = 3.1;
  const colors = await themeColors();
  await renderWithTheme(
    <GestureHandlerRootView>
      <ReorderList
        items={[
          {id: 'a', label: 'Transportation and travel', icon: 'car'},
          {id: 'b', label: 'Fuel', icon: 'fuel'},
        ]}
        colors={colors}
        onReorder={jest.fn()}
      />
    </GestureHandlerRootView>,
  );
  const name = screen.getByText('Transportation and travel');
  expect(name.props['numberOfLines']).toBe(3);
  const row = screen.getByLabelText('Transportation and travel');
  // Three 20-pt lines at 3.1× is 186; the row holds them with its padding.
  expect(Number(StyleSheet.flatten(row.props['style']).height)).toBeGreaterThanOrEqual(186);
});

it('keeps one line on a 60-tall row at the usual sizes', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <GestureHandlerRootView>
      <ReorderList items={[{id: 'a', label: 'Food', icon: 'pizza'}]} colors={colors} onReorder={jest.fn()} />
    </GestureHandlerRootView>,
  );
  expect(screen.getByText('Food').props['numberOfLines']).toBe(1);
  expect(StyleSheet.flatten(screen.getByLabelText('Food').props['style']).height).toBe(60);
});
