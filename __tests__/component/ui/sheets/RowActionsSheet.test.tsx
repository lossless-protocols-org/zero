/**
 * The hold menu of a list row, as drawn (canvas a-rowactions, a-cat-actions):
 * Edit, Delete, then the row's own actions, and an optional line under them.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {RowActionsSheet} from '../../../../src/ui/sheets/RowActionsSheet';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/atoms/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('lists Edit, Delete, then the extras in order, with the note under them', async () => {
  const moveUp = jest.fn();
  await renderWithTheme(
    <RowActionsSheet
      sheetId="row-actions-sheet"
      payload={{
        title: 'Grocery',
        onEdit: jest.fn(),
        onDelete: jest.fn(),
        extraActions: [
          {name: 'moveTop', label: 'Move to top', onPress: jest.fn()},
          {name: 'moveUp', label: 'Move up', onPress: moveUp},
        ],
        note: 'Two categories can be merged; two accounts never.',
      }}
    />,
  );
  expect(screen.getAllByRole('button').map(b => b.props['accessibilityLabel'])).toEqual([
    'close-sheet',
    'common.edit',
    'common.delete',
    'Move to top',
    'Move up',
  ]);
  expect(screen.getByText('Two categories can be merged; two accounts never.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Move up'}));
  jest.runAllTimers();
  expect(SheetManager.hide).toHaveBeenCalledWith('row-actions-sheet');
  expect(moveUp).toHaveBeenCalledTimes(1);
});

it('shows no note when the row has none', async () => {
  await renderWithTheme(<RowActionsSheet sheetId="row-actions-sheet" payload={{title: 'Lunch', onEdit: jest.fn()}} />);
  expect(screen.getAllByRole('button')).toHaveLength(2);
});
