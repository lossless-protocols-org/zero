/**
 * S-004 (run 2026-12-25, iPhone): reopening a saved budget, the sheet came up with the number
 * pad open and the amount field below the fold of its scrolling body, under Save and Remove
 * budget, so the amount was typed unseen. The field takes focus first and the pad shrinks the
 * body after, so the body itself shows the field whenever its room or the field's place changes.
 * Jest proves the scroll is asked for; where it lands is a device check.
 *
 * Second attempt (build T2, iPhone 17 simulator: still hidden on open). The sheet library's scroll
 * view puts a scroll back while the sheet is not at rest (use-worklet-scrollable.js: any scroll
 * event while translateY > minTranslate + 5 is answered with a scroll to the offset held before),
 * and the sheet is moving for the whole of its opening and again when it shifts for the pad. The
 * layouts come first and the sheet comes to rest after, so the scroll asked for on layout was
 * undone. The body now shows the field again when the sheet reports it is at rest (100).
 */
import React from 'react';
import {ScrollView} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {BudgetSheet} from '../../../../src/ui/sheets/BudgetSheet';
import {renderInApp} from '../../../harness/render';
import type {BudgetScopeList} from '../../../../src/domain/budgetScopes';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
// The harness sheet, in a view that keeps the sheet's position report as a prop the suite can fire.
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => {
  const {View: MockView} = require('react-native');
  const {CustomBottomSheet: MockDrawn} = require('../../../harness/mocks/bottomSheet');
  return {
    CustomBottomSheet: (props: {onPositionChange?: (percent: number) => void; children: React.ReactNode}) => (
      <MockView testID="mock-sheet" onPositionChange={props.onPositionChange}>
        <MockDrawn {...props} />
      </MockView>
    ),
  };
});

const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
beforeEach(() => scrollTo.mockClear());
// The sheet library measures its scroll view 100 ms after a layout, on a timer it does not clear
// when the view goes: let it run out before jest takes the environment down.
afterEach(() => new Promise(resolve => setTimeout(resolve, 150)));

const open = (scopes: BudgetScopeList) =>
  renderInApp(
    <BudgetSheet
      sheetId="budget-sheet"
      payload={{currencySymbol: '₹', currencyCode: 'INR', monthLabel: 'December', onSave: jest.fn(), scopes}}
    />,
  );

const layout = (testID: string, y: number, height: number) =>
  fireEvent(screen.getByTestId(testID), 'layout', {nativeEvent: {layout: {x: 0, y, width: 360, height}}});

const lastScroll = () => scrollTo.mock.calls.at(-1)?.[0];

it.each([
  ['a saved budget (Remove budget under Save)', 2000],
  ['a first budget', undefined],
])('scrolls the amount field into the room the number pad leaves: %s', async (_name, currentAmount) => {
  await open([
    {categoryId: '', name: 'Overall', isRecurring: true, currentAmount},
    {categoryId: 'food', name: 'Food', isRecurring: true},
  ]);
  // The field sits under three rows of chips; the pad leaves the body 180 of room.
  await layout('budget-amount-place', 250, 74);
  await layout('budget-body', 0, 180);
  // The field's bottom (324) and 8 of room under it end at the body's bottom edge.
  expect(lastScroll()).toEqual({y: 152, animated: false});
});

it('goes back to the top when the pad closes and everything fits', async () => {
  await open([{categoryId: '', name: 'Overall', isRecurring: true, currentAmount: 2000}]);
  await layout('budget-amount-place', 250, 74);
  await layout('budget-body', 0, 180);
  await layout('budget-body', 0, 420);
  expect(lastScroll()).toEqual({y: 0, animated: false});
});

it('follows the field when an error line makes it taller', async () => {
  await open([{categoryId: '', name: 'Overall', isRecurring: true, currentAmount: 2000}]);
  await layout('budget-body', 0, 180);
  await layout('budget-amount-place', 250, 96);
  expect(lastScroll()).toEqual({y: 174, animated: false});
});

describe('on opening, in the order the iPhone gives (layouts first, the sheet at rest after)', () => {
  /** The library reports the part of the sheet in sight, in percent, as it moves; 100 is at rest. */
  const sheetAt = (percent: number) => fireEvent(screen.getByTestId('mock-sheet'), 'positionChange', percent);

  it('shows the field once the sheet is at rest, the scroll asked for while it moved being undone', async () => {
    await open([
      {categoryId: '', name: 'Overall', isRecurring: true, currentAmount: 2000},
      {categoryId: 'food', name: 'Food', isRecurring: true},
    ]);
    // The sheet is laid out whole and starts to rise; the field has focus.
    await layout('budget-amount-place', 250, 74);
    await layout('budget-body', 0, 420);
    await sheetAt(40);
    // The pad arrives and shrinks the body while the sheet is still moving: the library undoes
    // whatever was asked for here, so it does not count.
    await layout('budget-body', 0, 180);
    await sheetAt(97);
    scrollTo.mockClear();

    await sheetAt(100);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(lastScroll()).toEqual({y: 152, animated: false});
  });

  it('asks for nothing while the sheet is still moving, and nothing before it is laid out', async () => {
    await open([{categoryId: '', name: 'Overall', isRecurring: true, currentAmount: 2000}]);
    await sheetAt(100);
    await layout('budget-amount-place', 250, 74);
    await layout('budget-body', 0, 180);
    scrollTo.mockClear();
    await sheetAt(60);
    await sheetAt(99);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
