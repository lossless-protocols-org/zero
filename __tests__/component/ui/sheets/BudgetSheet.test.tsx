/**
 * The budget sheet's amount is the app's AmountInput (design audit 2026-12,
 * X9, X10): the same frame as every amount, no "0" placeholder, and an amount
 * below the minimum shown as the field's own error (border, line, hint).
 *
 * B2, B5, B6, B7, B9 (design audit 2026-12): the switch's own subtitle says
 * which months the budget covers (no second line above it); the field is
 * named (B5, met by X9's AmountInput); the scope chips wrap under 12 and say
 * the budget each already has; the button is Save, as on every value sheet.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {BudgetSheet} from '../../../../src/ui/sheets/BudgetSheet';
import {renderInApp, themeColors} from '../../../harness/render';
import {setMockTranslations} from '../../../harness/mocks/reactI18next';
import type {BudgetScopeList} from '../../../../src/domain/budgetScopes';
import {clearErrorLog, getErrorLog} from '../../../../src/platform/errorLog';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

beforeEach(() => jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined));
afterEach(() => jest.restoreAllMocks());

const open = (onSave = jest.fn(), scopes?: BudgetScopeList) =>
  renderInApp(
    <BudgetSheet
      sheetId="budget-sheet"
      payload={{currencySymbol: '₹', currencyCode: 'INR', monthLabel: 'December', onSave, onRemove: jest.fn(), scopes}}
    />,
  );

const amount = () => screen.getByLabelText('sheets.monthlyBudgetLabel');

it('takes the amount in AmountInput, with no "0" placeholder', async () => {
  await open();
  expect(amount().props['placeholder']).toBeUndefined();
  expect(screen.getByTestId('budget-amount-box')).toBeTruthy();
});

it('shows an amount below the minimum as the field error', async () => {
  const colors = await themeColors();
  await open();
  await fireEvent.changeText(amount(), '0');
  const hint: unknown = amount().props['accessibilityHint'];
  expect(typeof hint).toBe('string');
  expect(screen.getByText(String(hint)).props['accessibilityLiveRegion']).toBe('polite');
  expect(StyleSheet.flatten(screen.getByTestId('budget-amount-box').props['style'])).toMatchObject({
    borderColor: colors.error,
  });
});

it('saves what was typed, a comma read as the decimal point', async () => {
  const onSave = jest.fn();
  await open(onSave);
  await fireEvent.changeText(amount(), '1500,50');
  await fireEvent.press(screen.getByRole('button', {name: 'common.save'}));
  // F54 (C15): a first budget applies every month unless switched off (was false).
  expect(onSave).toHaveBeenCalledWith(1500.5, true, undefined);
});

describe('B2, B5, B6, B7, B9', () => {
  beforeEach(() =>
    setMockTranslations({
      'sheets.everyMonthFrom': 'Every month from {{month}}',
      'sheets.monthOnly': '{{month}} only',
      'sheets.scopeChip': '{{name}} · {{amount}}',
      'sheets.scopeChipA11y': '{{name}}, budget {{amount}}',
    }),
  );
  afterEach(() => setMockTranslations({}));

  const scopes = (count: number): BudgetScopeList => [
    {categoryId: '', name: 'Overall', isRecurring: false},
    {categoryId: 'food', name: 'Tiffin', icon: 'pizza', color: '#112233', isRecurring: true, currentAmount: 3000},
    ...Array.from({length: count - 2}, (_, index) => ({
      categoryId: `c${index}`,
      name: `Category ${index}`,
      isRecurring: false,
    })),
  ];

  it('B2: the switch subtitle carries the months, with no second line', async () => {
    // F54 (C15): a first budget starts every month, so the order of the two words swapped.
    await open();
    expect(screen.getByText('Every month from December')).toBeTruthy();
    expect(screen.queryByText('sheets.budgetForEveryMonth')).toBeNull();
    await fireEvent.press(screen.getByRole('switch'));
    expect(screen.getByText('December only')).toBeTruthy();
    expect(screen.queryByText('sheets.budgetForMonth')).toBeNull();
  });

  it('B5: the amount field is named for screen readers', async () => {
    await open();
    expect(screen.getByLabelText('sheets.monthlyBudgetLabel')).toBeTruthy();
  });

  it('B7: the button is Save, for a new budget and for one already set', async () => {
    await open(jest.fn(), scopes(3));
    expect(screen.getByRole('button', {name: 'common.save'})).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', {name: 'Tiffin, budget 3,000'}));
    expect(screen.getByRole('button', {name: 'common.save'})).toBeTruthy();
    expect(screen.queryByRole('button', {name: 'common.update'})).toBeNull();
  });

  it('B9: a chip says the budget it has, in words and in its label', async () => {
    await open(jest.fn(), scopes(3));
    expect(screen.getByText('Tiffin · 3,000')).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Tiffin, budget 3,000'})).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Category 0'})).toBeTruthy();
  });

  it('B6: under 12 scopes the chips wrap; from 12 they scroll sideways', async () => {
    await open(jest.fn(), scopes(11));
    expect(screen.queryByTestId('budget-scopes-scroll')).toBeNull();
    expect(screen.getByRole('button', {name: 'Category 8'})).toBeTruthy();
    await open(jest.fn(), scopes(12));
    expect(screen.getByTestId('budget-scopes-scroll')).toBeTruthy();
  });
});

// Device pass 2026-12-05: "Remove budget" was an 18 dp line with no slop. It is the sheet's
// last row, so a bottom slop would be clipped on Android: the row itself is 48 tall.
it('"Remove budget" is a 48 tall target', async () => {
  await open(jest.fn(), [{categoryId: '', name: 'Overall', isRecurring: true, currentAmount: 3000}]);
  const remove = screen.getByRole('button', {name: 'sheets.removeBudget'});
  const slop = (remove.props['hitSlop'] ?? {}) as {top?: number; bottom?: number}; // an edge object when set
  const minHeight = Number(StyleSheet.flatten(remove.props['style']).minHeight ?? 0);
  expect(minHeight + (slop.top ?? 0) + (slop.bottom ?? 0)).toBeGreaterThanOrEqual(48);
  expect(minHeight).toBeGreaterThanOrEqual(48);
});

// I-038: Remove on a recurring budget asked "this month or onward" while the sheet's own iOS
// Modal was still going away, and the app froze. The sheet now closes (SheetManager.hide
// resolves after the Modal's onDismiss) and only then hands the remove to the screen.
it('closes the sheet before asking how to remove a recurring budget', async () => {
  let closed: (() => void) | undefined;
  jest.spyOn(SheetManager, 'hide').mockImplementation(
    () =>
      new Promise<undefined>(resolve => {
        closed = () => resolve(undefined);
      }),
  );
  const onRemove = jest.fn();
  await renderInApp(
    <BudgetSheet
      sheetId="budget-sheet"
      payload={{
        currencySymbol: '₹',
        currencyCode: 'INR',
        monthLabel: 'December',
        onRemove,
        scopes: [{categoryId: 'food', name: 'Food', isRecurring: true, currentAmount: 3000}],
        initialCategoryId: 'food',
      }}
    />,
  );
  await fireEvent.press(screen.getByRole('button', {name: 'sheets.removeBudget'}));
  expect(SheetManager.hide).toHaveBeenCalledWith('budget-sheet');
  expect(onRemove).not.toHaveBeenCalled();

  await act(async () => closed?.());
  expect(onRemove).toHaveBeenCalledWith(true, 'food');
});

// F95c (manual-2026-12, I-014): with the number pad up the sheet is held to the room above it, and
// Save, at the foot of a body that could not scroll, went under the pad (a tap there typed "2").
// The body scrolls and shrinks; Save sits under it, outside, so it stays above the pad.
it('keeps Save above the number pad: the body scrolls, Save sits under it', async () => {
  await open();
  const body = screen.getByTestId('budget-body');
  expect(body).toContainElement(amount());
  expect(body).not.toContainElement(screen.getByRole('button', {name: 'common.save'}));
  expect(StyleSheet.flatten(body.props['style'])).toMatchObject({flexShrink: 1});
});

// F54 (manual-2026-12, owner ruling C15): a first budget starts with "Apply every month" on.
it('starts a first budget with Apply every month on', async () => {
  await open();
  expect(screen.getByRole('switch')).toBeChecked();
});

// Carried from NOTICED (I-038's class): Save handed the budget to the screen while the sheet's
// iOS Modal was still going away. It now closes first, as Remove does, then saves.
it('closes the sheet before saving the budget', async () => {
  let closed: (() => void) | undefined;
  jest.spyOn(SheetManager, 'hide').mockImplementation(
    () =>
      new Promise<undefined>(resolve => {
        closed = () => resolve(undefined);
      }),
  );
  const onSave = jest.fn();
  await open(onSave);
  await fireEvent.changeText(amount(), '1500');
  await fireEvent.press(screen.getByRole('button', {name: 'common.save'}));
  expect(SheetManager.hide).toHaveBeenCalledWith('budget-sheet');
  expect(onSave).not.toHaveBeenCalled();

  await act(async () => closed?.());
  expect(onSave).toHaveBeenCalledWith(1500, true, undefined);
});

// Phase 4 review (silent failures): the close-then-hand-over chains had no catch of their own, so a
// callback that throws was lost. Each chain is logged now, so a future caller cannot fail silently.
describe('a callback that throws after the sheet closes', () => {
  beforeEach(() => clearErrorLog());
  const loggedOnce = async (message: string) => {
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
    expect(getErrorLog().filter(entry => entry.message.includes(message))).toHaveLength(1);
  };

  it('is written to the error log on Save', async () => {
    await open(
      jest.fn(() => {
        throw new Error('save callback broke');
      }),
    );
    await fireEvent.changeText(amount(), '1500');
    await fireEvent.press(screen.getByRole('button', {name: 'common.save'}));
    await loggedOnce('save callback broke');
  });

  it('is written to the error log on Remove', async () => {
    await renderInApp(
      <BudgetSheet
        sheetId="budget-sheet"
        payload={{
          currencySymbol: '₹',
          currencyCode: 'INR',
          monthLabel: 'December',
          onRemove: () => {
            throw new Error('remove callback broke');
          },
          scopes: [{categoryId: 'food', name: 'Food', isRecurring: true, currentAmount: 3000}],
          initialCategoryId: 'food',
        }}
      />,
    );
    await fireEvent.press(screen.getByRole('button', {name: 'sheets.removeBudget'}));
    await loggedOnce('remove callback broke');
  });
});
