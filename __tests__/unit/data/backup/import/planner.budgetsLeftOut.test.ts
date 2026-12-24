/**
 * Launch item A-08 (finding F-DATA-04): a restore counts every budget it leaves out.
 * The planner used to drop two kinds of budget with no count: a category budget whose category
 * is not in the file, and a second budget for the same month, type and category.
 *
 * E-003 (run 2026-12-25): a budget of a kind zero does not have ("weekly"; the file's reader takes
 * any text) was planned and counted under "Budgets", then shown nowhere. It is left out and
 * counted with the others. zero has only ever written 'monthly' and 'category'.
 */
import {buildImportPlan} from '../../../../../src/data/backup/import/planner';
import type {ExportData} from '../../../../../src/data/backup/export/validate';

type Budget = ExportData['budgets'][number];

const dataWith = (budgets: Budget[]): ExportData => ({
  users: [{username: 'Test', email: ''}],
  categories: [{name: 'Food', kind: 'expense'}],
  expenses: [],
  currencies: [],
  debtors: [],
  debts: [],
  budgets,
  accounts: [],
  incomes: [],
  transfers: [],
  checkpoints: [],
  recurring: [],
});

const overall = (month: string, amount: number): Budget => ({amount, month, budgetType: 'monthly'});
const forCategory = (month: string, amount: number, name?: string): Budget => ({
  amount,
  month,
  budgetType: 'category',
  ...(name === undefined ? {} : {category: {name}}),
});

describe('buildImportPlan: budgets left out are counted', () => {
  it('counts nothing when every budget comes in', () => {
    const plan = buildImportPlan(
      dataWith([overall('2026-10', 500), overall('2026-11', 600), forCategory('2026-10', 90, 'Food')]),
    );
    expect(plan.budgets).toHaveLength(3);
    expect(plan.stats).toMatchObject({budgets: 3, rejectedBudgets: 0});
  });

  it('counts a category budget whose category is not in the file, and one that names no category', () => {
    const plan = buildImportPlan(
      dataWith([forCategory('2026-10', 90, 'Food'), forCategory('2026-10', 70, 'Gone'), forCategory('2026-10', 60)]),
    );
    expect(plan.budgets.map(budget => budget.categoryName)).toEqual(['Food']);
    expect(plan.stats).toMatchObject({budgets: 1, rejectedBudgets: 2});
  });

  it('counts a second budget for the same month, type and category; the first one is kept', () => {
    const plan = buildImportPlan(
      dataWith([
        overall('2026-10', 500),
        overall('2026-10', 900),
        forCategory('2026-10', 90, 'Food'),
        forCategory('2026-10', 40, 'Food'),
        forCategory('2026-11', 40, 'Food'),
      ]),
    );
    expect(plan.budgets.map(budget => [budget.month, budget.budgetType, budget.amount])).toEqual([
      ['2026-10', 'monthly', 500],
      ['2026-10', 'category', 90],
      ['2026-11', 'category', 40],
    ]);
    expect(plan.stats).toMatchObject({budgets: 3, rejectedBudgets: 2});
  });

  it('counts a budget of a kind zero does not have, and plans only the ones it can show', () => {
    const plan = buildImportPlan(
      dataWith([
        overall('2026-12', 10000),
        forCategory('2026-12', 3000, 'Food'),
        {amount: 500, month: '2026-12', budgetType: 'weekly'},
        {amount: 700, month: '2026-12', budgetType: ''},
      ]),
    );
    expect(plan.budgets.map(budget => budget.budgetType)).toEqual(['monthly', 'category']);
    expect(plan.stats).toMatchObject({budgets: 2, rejectedBudgets: 2});
  });

  it('every budget in the file is either planned or counted as left out', () => {
    const budgets = [
      {amount: 500, month: '2026-10', budgetType: 'weekly'},
      overall('2026-10', 500),
      overall('2026-10', 900),
      forCategory('2026-10', 70, 'Gone'),
      forCategory('2026-10', 90, 'Food'),
    ];
    const {stats} = buildImportPlan(dataWith(budgets));
    expect(stats.budgets + stats.rejectedBudgets).toBe(budgets.length);
  });
});
