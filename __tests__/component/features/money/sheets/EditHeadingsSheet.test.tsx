/**
 * Edit headings (board a-headings): every heading with how many accounts are
 * under it, the pencil renames it through the caller (one batch over its
 * rows), "New heading" closes the sheet and opens the add form, and the
 * sentence that a heading changes only subtotals.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {EditHeadingsSheet} from '../../../../../src/features/money/sheets/EditHeadingsSheet';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/atoms/CustomBottomSheet', () => ({
  CustomBottomSheet: ({children}: {children: React.ReactNode}) => children,
}));

const headings = [
  {key: 'cards', label: 'Cards', count: 8, rows: {accountIds: ['a1'], debtorIds: []}},
  {key: 'friends', label: 'Friends', count: 4, rows: {accountIds: [], debtorIds: ['p1']}},
];

it('renames a heading over its rows, and shows the new word', async () => {
  const onRename = jest.fn().mockResolvedValue(true);
  await renderInApp(
    <EditHeadingsSheet sheetId="edit-headings-sheet" payload={{headings, onRename, onNew: jest.fn()}} />,
  );
  expect(screen.getByText('Cards')).toBeTruthy();
  expect(screen.getAllByText('debtsTab.headingCount')).toHaveLength(2);
  expect(screen.getByText('debtsTab.headingsSentence')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('rename-friends'));
  await fireEvent.changeText(screen.getByDisplayValue('Friends'), 'Mates');
  await fireEvent.press(screen.getByLabelText('common.done'));
  await act(() => Promise.resolve());
  expect(onRename).toHaveBeenCalledWith({accountIds: [], debtorIds: ['p1']}, 'Mates');
  expect(screen.getByText('Mates')).toBeTruthy();
  expect(screen.queryByText('Friends')).toBeNull();
});

it('New heading closes the sheet and then opens the add form', async () => {
  jest.useFakeTimers();
  const hide = jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
  const onNew = jest.fn();
  await renderInApp(
    <EditHeadingsSheet sheetId="edit-headings-sheet" payload={{headings, onRename: jest.fn(), onNew}} />,
  );
  await fireEvent.press(screen.getByLabelText('debtsTab.newHeading'));
  expect(hide).toHaveBeenCalledWith('edit-headings-sheet');
  await act(() => {
    jest.advanceTimersByTime(300);
  });
  expect(onNew).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
});
