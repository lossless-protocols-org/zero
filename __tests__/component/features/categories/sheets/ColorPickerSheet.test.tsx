/**
 * The colour sheet (manual-2026-12 F75, owner C21): each of the 15 palette
 * swatches is read by its plain colour name, not "Colour 1 of 15", and the
 * chosen one is marked selected.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {ColorPickerSheet} from '../../../../../src/features/categories/sheets/ColorPickerSheet';
import {renderInApp} from '../../../../harness/render';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import en from '../../../../../src/i18n/locales/en.json';
import palette from '../../../../../assets/jsons/categoryColors.json';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));
jest.mock('@shopify/flash-list', () => {
  const {View} = require('react-native');
  return {
    FlashList: ({data, renderItem}: {data: string[]; renderItem: (info: {item: string; index: number}) => unknown}) => (
      <View>
        {data.map((item, index) => (
          <View key={item}>{renderItem({item, index}) as React.ReactNode}</View>
        ))}
      </View>
    ),
  };
});

beforeAll(() =>
  setMockTranslations({
    'sheets.colourOption': en.sheets.colourOption,
    ...Object.fromEntries(Object.entries(en.colourNames).map(([key, name]) => [`colourNames.${key}`, name])),
  }),
);
afterAll(() => setMockTranslations({}));

it('names each colour swatch and marks the chosen one selected', async () => {
  await renderInApp(<ColorPickerSheet sheetId="color-picker-sheet" payload={{selectedColor: '#3D9090'}} />);
  // Every button but the sheet's close.
  const swatches = screen.getAllByRole('button').filter(button => button.props['accessibilityLabel'] !== 'close-sheet');
  const hexes = Object.keys(palette);
  expect(swatches).toHaveLength(hexes.length);
  const names = swatches.map(swatch => String(swatch.props['accessibilityLabel']));
  for (const name of names) {
    expect(name).not.toMatch(/colourNames\.|Colour \d/);
  }
  // Fifteen different names: the three greens, the two blues and the two greys read apart.
  expect(new Set(names.map(name => name.split(',')[0])).size).toBe(hexes.length);
  expect(screen.getByLabelText('Teal, 8 of 15').props['accessibilityState']).toMatchObject({selected: true});
  expect(screen.getByLabelText('Red, 1 of 15').props['accessibilityState']).toMatchObject({selected: false});
});
