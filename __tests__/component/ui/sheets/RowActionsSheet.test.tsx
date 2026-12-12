/**
 * The hold menu of a list row, as drawn (canvas a-rowactions, a-cat-actions):
 * Edit, Delete, then the row's own actions. R6 (design audit 2026-12): Delete
 * is drawn in `danger`, icon and label; a row whose second action removes
 * nothing (a coming-up row's Skip) keeps ink and its own icons. P4-H11: the
 * explainer line under the actions is gone (the categories one was its only use).
 */
import React from 'react';
import {fireEvent, screen, within} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {RowActionsSheet} from '../../../../src/ui/sheets/RowActionsSheet';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));
// An icon as its name and colour, so a test can say which glyph is drawn in what.
jest.mock('../../../../src/ui/atoms/Icons', () => {
  const {View} = require('react-native');
  return {Icon: ({name, color}: {name: string; color: string}) => <View testID={`icon-${name}`} iconColor={color} />};
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('lists Edit, Delete, then the extras in order', async () => {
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
  await fireEvent.press(screen.getByRole('button', {name: 'Move up'}));
  jest.runAllTimers();
  expect(SheetManager.hide).toHaveBeenCalledWith('row-actions-sheet');
  expect(moveUp).toHaveBeenCalledTimes(1);
});

it('shows only the actions the row has', async () => {
  await renderWithTheme(<RowActionsSheet sheetId="row-actions-sheet" payload={{title: 'Lunch', onEdit: jest.fn()}} />);
  expect(screen.getAllByRole('button')).toHaveLength(2);
});

it('R6: Delete is danger, icon and label; Edit stays ink', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <RowActionsSheet sheetId="row-actions-sheet" payload={{title: 'Lunch', onEdit: jest.fn(), onDelete: jest.fn()}} />,
  );
  expect(screen.getByText('common.delete')).toHaveStyle({color: colors.danger});
  expect(within(screen.getByRole('button', {name: 'common.delete'})).getByTestId('icon-trash-2')).toHaveProp(
    'iconColor',
    colors.danger,
  );
  expect(within(screen.getByRole('button', {name: 'common.edit'})).getByTestId('icon-pencil')).toHaveProp(
    'iconColor',
    colors.primaryText,
  );
  expect(screen.getByText('common.edit')).toHaveStyle({color: colors.primaryText});
});

it('R6: a second action that removes nothing (Skip) stays ink, with the row’s own icons', async () => {
  const colors = await themeColors();
  await renderWithTheme(
    <RowActionsSheet
      sheetId="row-actions-sheet"
      payload={{
        title: 'Rent',
        onEdit: jest.fn(),
        onDelete: jest.fn(),
        editLabel: 'Paid',
        deleteLabel: 'Skip',
        editIcon: 'check',
        deleteIcon: 'x',
        deleteRemoves: false,
      }}
    />,
  );
  expect(screen.getByText('Skip')).toHaveStyle({color: colors.primaryText});
  expect(within(screen.getByRole('button', {name: 'Skip'})).getByTestId('icon-x')).toHaveProp(
    'iconColor',
    colors.primaryText,
  );
  expect(within(screen.getByRole('button', {name: 'Paid'})).getByTestId('icon-check')).toBeTruthy();
});

// N82 (design audit 2026-12): each action is the shared row height, 56.
it('each action is at least 56 tall', async () => {
  await renderWithTheme(
    <RowActionsSheet
      sheetId="row-actions-sheet"
      payload={{title: 'Grocery', onEdit: jest.fn(), onDelete: jest.fn()}}
    />,
  );
  for (const name of ['common.edit', 'common.delete']) {
    expect(StyleSheet.flatten(screen.getByRole('button', {name}).props['style'])).toMatchObject({minHeight: 56});
  }
});
