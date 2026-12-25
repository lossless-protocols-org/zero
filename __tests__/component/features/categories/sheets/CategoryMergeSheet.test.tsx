/**
 * Where a used category's entries go when it is deleted: the other
 * categories of its kind; picking one closes the sheet and hands it back.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {CategoryMergeSheet} from '../../../../../src/features/categories/sheets/CategoryMergeSheet';
import type {CategoryData} from '../../../../../src/domain/types';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {renderWithTheme} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));

const category = (id: string, name: string): CategoryData => ({
  id,
  name,
  kind: 'expense',
  categoryStatus: true,
  userId: 'u1',
  icon: 'utensils',
  color: '#3D9960',
  sortOrder: 0,
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
  setMockTranslations({'categories.mergeBody': '{{count}} use {{name}}'});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  setMockTranslations({});
});

it('says how many entries and plans use it, lists the others, and hands back the one picked', async () => {
  const onSelect = jest.fn();
  // The sheet's own ScrollView is a gesture-handler one.
  await renderWithTheme(
    <GestureHandlerRootView>
      <CategoryMergeSheet
        sheetId="category-merge-sheet"
        payload={{
          name: 'Grocery',
          uses: 12,
          categories: [category('food', 'Food'), category('fuel', 'Fuel')],
          onSelect,
        }}
      />
    </GestureHandlerRootView>,
  );
  expect(screen.getByText('12 use Grocery')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Fuel'}));
  expect(SheetManager.hide).toHaveBeenCalledWith('category-merge-sheet');
  jest.runAllTimers();
  expect(onSelect).toHaveBeenCalledWith('fuel');
});

it('M14b offers Archive instead, which closes the sheet and archives without picking a category', async () => {
  const onSelect = jest.fn();
  const onArchive = jest.fn();
  await renderWithTheme(
    <GestureHandlerRootView>
      <CategoryMergeSheet
        sheetId="category-merge-sheet"
        payload={{name: 'Grocery', uses: 12, categories: [category('food', 'Food')], onSelect, onArchive}}
      />
    </GestureHandlerRootView>,
  );
  await fireEvent.press(screen.getByRole('button', {name: 'categories.mergeArchiveInstead'}));
  expect(SheetManager.hide).toHaveBeenCalledWith('category-merge-sheet');
  jest.runAllTimers();
  expect(onArchive).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
});

/**
 * C3 (design audit 2026-12): four category tiles each drew their own (the
 * colour at 0.094 here). Every category tile is the Row's one tile now (B1 §E,
 * X13): 36, radius 10, the category's colour at 0.12 behind its glyph in it.
 */
it('C3 draws each category on the Row’s one tile', async () => {
  await renderWithTheme(
    <GestureHandlerRootView>
      <CategoryMergeSheet
        sheetId="category-merge-sheet"
        payload={{name: 'Grocery', uses: 1, categories: [category('food', 'Food')], onSelect: jest.fn()}}
      />
    </GestureHandlerRootView>,
  );
  const tile = StyleSheet.flatten(screen.getByTestId('row-tile').props['style']);
  expect(tile).toMatchObject({width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(61, 153, 96, 0.12)'});
});
