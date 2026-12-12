/**
 * Tickets: M12.
 */
import {budgetScopeOptions} from '../../../src/domain/budgetScopes';
import {parseBudgetMonth} from '../../../src/domain/budgetMath';

const budget = (amount: number, month: string) => ({amount, monthKey: parseBudgetMonth(month)});

describe('budgetScopeOptions (one list for Reports and Settings)', () => {
  // F54 (C15): Fuel has no budget, so its scope starts every month (was false).
  it('lists the overall budget first, then each active category with its own budget', () => {
    const scopes = budgetScopeOptions(
      'Overall',
      budget(500, 'recurring:2026-01'),
      [
        {id: 'c1', name: 'Food', icon: 'pizza', color: '#111111'},
        {id: 'c2', name: 'Fuel', icon: '', color: ''},
      ],
      {c1: budget(100, '2026-10')},
    );
    expect(scopes).toEqual([
      {categoryId: '', name: 'Overall', currentAmount: 500, isRecurring: true},
      {categoryId: 'c1', name: 'Food', icon: 'pizza', color: '#111111', currentAmount: 100, isRecurring: false},
      {categoryId: 'c2', name: 'Fuel', icon: undefined, color: undefined, currentAmount: undefined, isRecurring: true},
    ]);
  });

  // F54 (owner ruling C15): a scope with no budget yet starts with "Apply every month" on.
  it('has no amount for an overall scope with no budget set, and starts it every month', () => {
    expect(budgetScopeOptions('Overall', null, [], {})).toEqual([
      {categoryId: '', name: 'Overall', currentAmount: undefined, isRecurring: true},
    ]);
  });
});
