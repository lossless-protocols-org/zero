/**
 * N-02, N-68 (the iOS freeze class, I-038): what the sheet hands over (a
 * dialog, a navigation) started 250 ms after the sheet was told to hide, by
 * a timer. On a slow close the Modal was still going away and iOS froze.
 * The hand-over now waits for the hide itself, as BudgetSheet does.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {EditHeadingsSheet} from '../../../../../src/features/money/sheets/EditHeadingsSheet';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => ({
  CustomBottomSheet: ({children}: {children: React.ReactNode}) => children,
}));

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

it('N-02 the add form opens only once the sheet has hidden', async () => {
  const finishHide = heldHide();
  const onNew = jest.fn();
  await renderInApp(
    <EditHeadingsSheet sheetId="edit-headings-sheet" payload={{headings: [], onRename: jest.fn(), onNew}} />,
  );
  await fireEvent.press(screen.getByLabelText('debtsTab.newHeading'));
  expect(SheetManager.hide).toHaveBeenCalledWith('edit-headings-sheet');
  await longAfter();
  expect(onNew).not.toHaveBeenCalled();
  await finishHide();
  expect(onNew).toHaveBeenCalledTimes(1);
});
