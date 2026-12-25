/**
 * Edit headings (board a-headings): every heading with how many accounts and
 * people are under it, counted by kind (D8: "3 people", not "3 accounts");
 * the whole heading row renames it through the caller (one batch over its
 * rows; D10: the row is the 48 dp target, the pencil only a mark), "New
 * heading" closes the sheet and opens the add form, and the sentence that a
 * heading changes only subtotals (Free: no account words, D8).
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {EditHeadingsSheet} from '../../../../../src/features/money/sheets/EditHeadingsSheet';
import {renderInApp} from '../../../../harness/render';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import en from '../../../../../src/i18n/locales/en.json';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => ({
  CustomBottomSheet: ({children}: {children: React.ReactNode}) => children,
}));

const headings = [
  {key: 'cards', label: 'Cards', rows: {accountIds: ['a1', 'a2'], debtorIds: []}},
  {key: 'friends', label: 'Friends', rows: {accountIds: [], debtorIds: ['p1', 'p2', 'p3']}},
  {key: 'family', label: 'Family', rows: {accountIds: ['a3'], debtorIds: ['p4']}},
];

beforeEach(() =>
  setMockTranslations({
    'debtsTab.headingCount': '{{count}} accounts',
    'debtsTab.headingPeople': '{{count}} people',
    'debtsTab.headingAccountsAndPeople': '{{accounts}} · {{people}}',
    'debtsTab.renameHeading': 'Rename {{name}}, {{counts}}',
  }),
);
afterEach(() => {
  setMockTranslations({});
  setEntitlement();
});

it('counts each heading by kind: accounts, people, or both (D8)', async () => {
  setEntitlement({state: 'subscribed'});
  await renderInApp(
    <EditHeadingsSheet sheetId="edit-headings-sheet" payload={{headings, onRename: jest.fn(), onNew: jest.fn()}} />,
  );
  expect(screen.getByText('2 accounts')).toBeTruthy();
  expect(screen.getByText('3 people')).toBeTruthy();
  expect(screen.getByText('1 accounts · 1 people')).toBeTruthy();
  expect(screen.getByText('debtsTab.headingsSentence')).toBeTruthy();
});

it('without Pro, the sentence names no account (D8)', async () => {
  await renderInApp(
    <EditHeadingsSheet sheetId="edit-headings-sheet" payload={{headings, onRename: jest.fn(), onNew: jest.fn()}} />,
  );
  expect(screen.getByText('debtsTab.headingsSentenceFree')).toBeTruthy();
  expect(screen.queryByText('debtsTab.headingsSentence')).toBeNull();
});

it('the whole heading row starts the rename, at 48 dp or more, named with its count (D10)', async () => {
  await renderInApp(
    <EditHeadingsSheet sheetId="edit-headings-sheet" payload={{headings, onRename: jest.fn(), onNew: jest.fn()}} />,
  );
  const row = screen.getByRole('button', {name: 'Rename Friends, 3 people'});
  expect(row.props['testID']).toBe('rename-friends');
  expect(StyleSheet.flatten(row.props['style']).minHeight).toBeGreaterThanOrEqual(48);
  await fireEvent.press(screen.getByText('Friends'));
  expect(screen.getByDisplayValue('Friends')).toBeTruthy();
});

it('renames a heading over its rows, and shows the new word', async () => {
  const onRename = jest.fn().mockResolvedValue(true);
  await renderInApp(
    <EditHeadingsSheet sheetId="edit-headings-sheet" payload={{headings, onRename, onNew: jest.fn()}} />,
  );
  expect(screen.getByText('Cards')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('rename-friends'));
  await fireEvent.changeText(screen.getByDisplayValue('Friends'), 'Mates');
  await fireEvent.press(screen.getByLabelText('common.done'));
  await act(() => Promise.resolve());
  expect(onRename).toHaveBeenCalledWith({accountIds: [], debtorIds: ['p1', 'p2', 'p3']}, 'Mates');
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

// F111 (manual-2026-12, A-048/I-067): the rename tick was 18 wide (only a 44 height); a slop is not measured.
it('gives the rename Done button a 48 by 48 target', async () => {
  await renderInApp(
    <EditHeadingsSheet sheetId="edit-headings-sheet" payload={{headings, onRename: jest.fn(), onNew: jest.fn()}} />,
  );
  await fireEvent.press(screen.getByText('Friends'));
  const done = screen.getByRole('button', {name: 'common.done'});
  expect(StyleSheet.flatten(done.props['style'])).toMatchObject({minHeight: 48, minWidth: 48});
});

// Audit 2026-12-24, B163: Money and Debts put two headings of one word together, so the open sheet
// must too: it relabelled only the edited row and showed the word twice until it was opened again.
it("B163: renaming a heading to another heading's word shows one row with both counts", async () => {
  setEntitlement({state: 'subscribed'});
  const onRename = jest.fn().mockResolvedValue(true);
  await renderInApp(
    <EditHeadingsSheet sheetId="edit-headings-sheet" payload={{headings, onRename, onNew: jest.fn()}} />,
  );
  await fireEvent.press(screen.getByTestId('rename-cards'));
  await fireEvent.changeText(screen.getByDisplayValue('Cards'), ' family ');
  await fireEvent.press(screen.getByLabelText('common.done'));
  await act(() => Promise.resolve());
  expect(onRename).toHaveBeenCalledWith({accountIds: ['a1', 'a2'], debtorIds: []}, 'family');
  expect(screen.queryByText('Cards')).toBeNull();
  expect(screen.queryByText('family')).toBeNull();
  expect(screen.getAllByText('Family')).toHaveLength(1);
  expect(screen.getByText('3 accounts · 1 people')).toBeTruthy();
  // The one row left renames every row now under it.
  await fireEvent.press(screen.getByText('Family'));
  await fireEvent.changeText(screen.getByDisplayValue('Family'), 'Home');
  await fireEvent.press(screen.getByLabelText('common.done'));
  await act(() => Promise.resolve());
  expect(onRename).toHaveBeenLastCalledWith({accountIds: ['a3', 'a1', 'a2'], debtorIds: ['p4']}, 'Home');
});

// B164: the sheet renames; it cannot reorder (people carry no stored order), so the sentence must not say so.
it('B164: the sentences name only what can be done: no reordering', () => {
  expect(en.debtsTab.headingsSentence).not.toMatch(/reorder/i);
  expect(en.debtsTab.headingsSentenceFree).not.toMatch(/reorder/i);
  expect(en.debtsTab.headingsSentence).toMatch(/changes no balance and no total/);
  expect(en.debtsTab.headingsSentenceFree).toMatch(/changes no balance and no total/);
});
