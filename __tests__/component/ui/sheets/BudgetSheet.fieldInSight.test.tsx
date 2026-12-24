/**
 * S-004 (run 2026-12-25, iPhone): reopening a saved budget, the sheet came up with the number
 * pad open and the amount field below the fold of its scrolling body, under Save and Remove
 * budget, so the amount was typed unseen. The field takes focus first and the pad shrinks the
 * body after, so the body itself shows the field whenever its room or the field's place changes.
 * Jest proves the scroll is asked for; where it lands is a device check.
 */
import React from 'react';
import {ScrollView} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {BudgetSheet} from '../../../../src/ui/sheets/BudgetSheet';
import {renderInApp} from '../../../harness/render';
import type {BudgetScopeList} from '../../../../src/domain/budgetScopes';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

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
