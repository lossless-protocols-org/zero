/**
 * N-02, N-68 (the iOS freeze class, I-038): what the sheet hands over (a
 * dialog, a navigation) started 250 ms after the sheet was told to hide, by
 * a timer. On a slow close the Modal was still going away and iOS froze.
 * The hand-over now waits for the hide itself, as BudgetSheet does.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {CategoryMergeSheet} from '../../../../../src/features/categories/sheets/CategoryMergeSheet';
import type {CategoryData} from '../../../../../src/domain/types';
import {renderWithTheme} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));

const fuel: CategoryData = {
  id: 'fuel',
  name: 'Fuel',
  kind: 'expense',
  categoryStatus: true,
  userId: 'u1',
  icon: 'utensils',
  color: '#3D9960',
  sortOrder: 0,
};

/** A hide that has not finished until `finish` is called. */
const heldHide = () => {
  let finish: () => void = () => undefined;
  const done = new Promise<void>(resolve => {
    finish = resolve;
  });
  // Only its settling is used; the sheet's own return value is not read.
  jest.spyOn(SheetManager, 'hide').mockReturnValue(done as ReturnType<typeof SheetManager.hide>);
  return async () => {
    finish();
    await act(async () => {
      await done;
    });
  };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const longAfter = () =>
  act(() => {
    jest.advanceTimersByTime(2000);
  });

const show = (payload: {onSelect?: (id: string) => void; onArchive?: () => void}) =>
  renderWithTheme(
    <GestureHandlerRootView>
      <CategoryMergeSheet
        sheetId="category-merge-sheet"
        payload={{name: 'Grocery', uses: 12, categories: [fuel], ...payload}}
      />
    </GestureHandlerRootView>,
  );

it('N-02 the picked category is handed back only once the sheet has hidden', async () => {
  const finishHide = heldHide();
  const onSelect = jest.fn();
  await show({onSelect});
  await fireEvent.press(screen.getByRole('button', {name: 'Fuel'}));
  await longAfter();
  expect(onSelect).not.toHaveBeenCalled();
  await finishHide();
  expect(onSelect).toHaveBeenCalledWith('fuel');
});

it('N-02 "archive instead" is handed back only once the sheet has hidden', async () => {
  const finishHide = heldHide();
  const onArchive = jest.fn();
  await show({onSelect: jest.fn(), onArchive});
  await fireEvent.press(screen.getByRole('button', {name: 'categories.mergeArchiveInstead'}));
  await longAfter();
  expect(onArchive).not.toHaveBeenCalled();
  await finishHide();
  expect(onArchive).toHaveBeenCalledTimes(1);
});
