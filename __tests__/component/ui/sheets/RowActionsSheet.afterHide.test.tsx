/**
 * N-02, N-68 (the iOS freeze class, I-038): what the sheet hands over (a
 * dialog, a navigation) started 250 ms after the sheet was told to hide, by
 * a timer. On a slow close the Modal was still going away and iOS froze.
 * The hand-over now waits for the hide itself, as BudgetSheet does.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {RowActionsSheet} from '../../../../src/ui/sheets/RowActionsSheet';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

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

it('N-02 a row action runs only once the sheet has hidden, however long that takes', async () => {
  const finishHide = heldHide();
  const onDelete = jest.fn();
  await renderWithTheme(<RowActionsSheet sheetId="row-actions-sheet" payload={{title: 'Grocery', onDelete}} />);
  await fireEvent.press(screen.getByRole('button', {name: 'common.delete'}));
  expect(SheetManager.hide).toHaveBeenCalledWith('row-actions-sheet');
  await longAfter();
  expect(onDelete).not.toHaveBeenCalled();
  await finishHide();
  expect(onDelete).toHaveBeenCalledTimes(1);
});
