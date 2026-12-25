/**
 * F77 (manual-2026-12): an archived category's row, under the list, is a
 * whole 48 touch target (gs.minTouch), not padding around one line of text.
 * FlashList is a stand-in that draws only its footer, where the rows are.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {act, screen} from '@testing-library/react-native';
import {CategoryScreen} from '../../../../../src/features/categories/screens/CategoryScreen';
import {softDeleteCategoryById} from '../../../../../src/data/services/categoryService';
import {store} from '../../../../../src/store/store';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {MIN_TOUCH} from '../../../../../src/ui/globalStyles';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('@shopify/flash-list', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    FlashList: ReactActual.forwardRef(
      (props: {ListFooterComponent?: React.ReactElement | null}, _ref) => props.ListFooterComponent ?? null,
    ),
  };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

it('draws each archived category as a row at least 48 tall', async () => {
  const seed = await seedAccounts();
  await softDeleteCategoryById(seed.snacks);
  await store.dispatch(fetchCategories());
  await renderInApp(<CategoryScreen />);
  await act(() => new Promise<void>(resolve => setTimeout(resolve, 20)));
  const row = screen.getByRole('button', {name: 'Snacks'});
  expect(StyleSheet.flatten(row.props['style'])?.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH);
});
