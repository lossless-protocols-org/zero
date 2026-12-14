/**
 * Deleting a category that entries use asks where they should go: the two
 * names are merged (thesis section 4, "Merging"; section 8). Every entry and
 * plan that named the one now names the other, the one no longer exists, and
 * only the two names' totals change. Real LokiJS database.
 */
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../src/data/database/database';
import type {Budget} from '../../../../src/data/database/models/Budget';
import {defaultIncomeCategoryId} from '../../../../src/data/database/defaultIncomeCategory';
import {
  CategoryRuleError,
  countCategoryUses,
  getCategoryById,
  mergeCategories,
  CATEGORY_USERS,
  deleteUnusedCategoryById,
  softDeleteCategoryById,
  unarchiveCategory,
} from '../../../../src/data/services/categoryService';
import {schema} from '../../../../src/data/database/schema';
import {periodFor} from '../../../../src/domain/period';
import {createRule, type RuleFields} from '../../../../src/data/services/recurringService';
import type {IsoDay} from '../../../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';
import * as services from '../../../harness/services';
import {seedCategory} from '../../../harness/seedCategory';

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
});

const today = '2026-11-22' as IsoDay; // written as YYYY-MM-DD
const rule = (categoryId: string): RuleFields => ({
  target: 'expense',
  title: 'Chips box',
  categoryId,
  accountId: seed.bank,
  toAccountId: null,
  amount: 300,
  cadence: 'monthly',
  interval: 1,
  startDate: '2026-12-01',
  endDate: null,
  remindDaysBefore: null,
});
const categoryOf = async (table: string, id: string) =>
  ((await database.get(table).query(Q.where('id', id)).unsafeFetchRaw()) as Array<{category_id: string}>)[0]
    ?.category_id;
const ruleError = (write: Promise<unknown>) =>
  write.then(
    () => 'accepted',
    (error: unknown) => (error instanceof CategoryRuleError ? error.rule : String(error)),
  );

it('counts the entries and plans that name a category', async () => {
  const food = await services.createCategory('Food', seed.userId, null, null, 'expense');
  expect(await countCategoryUses(food)).toBe(0);
  await services.createExpense(seed.userId, 'Lunch', 120, '', food, '2026-11-02');
  await services.upsertBudget(
    seed.userId,
    4000,
    {kind: 'month', yearMonth: '2026-11'},
    {
      budgetType: 'category',
      categoryId: food,
    },
  );
  await createRule(seed.userId, rule(food), today);
  expect(await countCategoryUses(food)).toBe(3);
});

it('moves every entry and plan onto the remaining category and removes the other', async () => {
  const food = await services.createCategory('Food', seed.userId, null, null, 'expense');
  const lunch = await services.createExpense(seed.userId, 'Lunch', 120, '', seed.snacks, '2026-11-02');
  const dinner = await services.createExpense(seed.userId, 'Dinner', 300, '', food, '2026-11-03');
  const ruleId = await createRule(seed.userId, rule(seed.snacks), today);
  await services.upsertBudget(
    seed.userId,
    500,
    {kind: 'month', yearMonth: '2026-10'},
    {
      budgetType: 'category',
      categoryId: seed.snacks,
    },
  );

  await mergeCategories(seed.snacks, food);

  expect(await categoryOf('expenses', lunch)).toBe(food);
  expect(await categoryOf('expenses', dinner)).toBe(food);
  expect(await categoryOf('recurring_rules', ruleId)).toBe(food);
  const budgets = await database.get<Budget>('budgets').query().fetch();
  expect(budgets.map(b => [b.categoryId, b.month, b.amount])).toEqual([[food, '2026-10', 500]]);
  expect(await getCategoryById(seed.snacks)).toBeNull();
  expect(await countCategoryUses(food)).toBe(4);
});

it('keeps the remaining category’s budget for a month both had one for', async () => {
  const food = await services.createCategory('Food', seed.userId, null, null, 'expense');
  const scope = (categoryId: string) => ({budgetType: 'category' as const, categoryId});
  await services.upsertBudget(seed.userId, 500, {kind: 'month', yearMonth: '2026-11'}, scope(seed.snacks));
  await services.upsertBudget(seed.userId, 4000, {kind: 'month', yearMonth: '2026-11'}, scope(food));

  await mergeCategories(seed.snacks, food);

  const budgets = await database.get<Budget>('budgets').query().fetch();
  expect(budgets.map(b => [b.categoryId, b.month, b.amount])).toEqual([[food, '2026-11', 4000]]);
});

it('merges two income categories: money in follows', async () => {
  const salary = defaultIncomeCategoryId(seed.userId);
  const freelance = await services.createCategory('Freelance', seed.userId, null, null, 'income');
  const income = await services.createIncome(seed.userId, {
    categoryId: freelance,
    amount: 900,
    date: '2026-11-04',
    note: 'logo',
  });

  await mergeCategories(freelance, salary);

  expect(await categoryOf('incomes', income)).toBe(salary);
  expect(await getCategoryById(freelance)).toBeNull();
});

it('makes an archived remaining category active again (merging removes a closing mark)', async () => {
  const food = await services.createCategory('Food', seed.userId, null, null, 'expense');
  await services.softDeleteCategoryById(food);
  await mergeCategories(seed.snacks, food);
  expect((await getCategoryById(food))?.categoryStatus).toBe(true);
});

it('refuses two kinds, two users, or one category twice, and changes nothing', async () => {
  const lunch = await services.createExpense(seed.userId, 'Lunch', 120, '', seed.snacks, '2026-11-02');
  const salary = defaultIncomeCategoryId(seed.userId);
  const other = await services.createCategory('Food', 'someone-else', null, null, 'expense');
  expect(await ruleError(mergeCategories(seed.snacks, salary))).toBe('notMergeable');
  expect(await ruleError(mergeCategories(seed.snacks, other))).toBe('notMergeable');
  expect(await ruleError(mergeCategories(seed.snacks, seed.snacks))).toBe('notMergeable');
  expect(await ruleError(mergeCategories('missing', seed.snacks))).toBe('notMergeable');
  expect(await categoryOf('expenses', lunch)).toBe(seed.snacks);
  expect(await getCategoryById(seed.snacks)).not.toBeNull();
});

/**
 * M14b (owner, 29 Nov 2026): a used category can be archived again, as in
 * 2.8, besides being merged. Archived, it leaves the pickers; its entries,
 * plans and figures stay as they were; and it can be brought back.
 */
describe('archive and bring back (M14b)', () => {
  it('archiving a used category keeps every entry and plan on it, and the month total', async () => {
    const lunch = await services.createExpense(seed.userId, 'Lunch', 120, '', seed.snacks, '2026-11-02T13:00:00');
    await services.createExpense(seed.userId, 'Chips', 30, '', seed.snacks, '2026-11-03T18:00:00');
    const ruleId = await createRule(seed.userId, rule(seed.snacks), today);
    const month = () => services.getAllExpensesByMonth(seed.userId, periodFor('2026-11'));
    const sum = async () => (await month()).reduce((total, e) => total + e.amount, 0);
    expect(await sum()).toBe(150); // 120 + 30

    await softDeleteCategoryById(seed.snacks);

    expect((await getCategoryById(seed.snacks))?.categoryStatus).toBe(false);
    expect(await categoryOf('expenses', lunch)).toBe(seed.snacks);
    expect(await categoryOf('recurring_rules', ruleId)).toBe(seed.snacks);
    expect(await countCategoryUses(seed.snacks)).toBe(3); // two entries, one plan
    expect(await sum()).toBe(150);
    expect((await month()).map(e => e.category?.name)).toEqual(['Snacks', 'Snacks']);
  });

  it('brings an archived category back with its entries, in its old place', async () => {
    const lunch = await services.createExpense(seed.userId, 'Lunch', 120, '', seed.snacks, '2026-11-02T13:00:00');
    const before = await getCategoryById(seed.snacks);
    await softDeleteCategoryById(seed.snacks);

    await unarchiveCategory(seed.snacks);

    const after = await getCategoryById(seed.snacks);
    expect(after?.categoryStatus).toBe(true);
    expect(after?.sortOrder).toBe(before?.sortOrder);
    expect(await categoryOf('expenses', lunch)).toBe(seed.snacks);
  });

  it('refuses to bring one back while an active category of its kind has its name, and changes nothing', async () => {
    await softDeleteCategoryById(seed.snacks);
    // An active twin, as older data and a restored old backup can hold. Written straight to the
    // table: since A-05 the service refuses to make one (categoryService.archivedName.test.ts).
    const twin = 'twin';
    await seedCategory(database, twin, {userId: seed.userId, name: ' snacks'});
    expect(await ruleError(unarchiveCategory(seed.snacks))).toBe('duplicateName');
    expect((await getCategoryById(seed.snacks))?.categoryStatus).toBe(false);
    expect((await getCategoryById(twin))?.categoryStatus).toBe(true);
  });

  it('an income category of the same name is not in the way (names are per kind)', async () => {
    await softDeleteCategoryById(seed.snacks);
    await services.createCategory('Snacks', seed.userId, null, null, 'income');
    await unarchiveCategory(seed.snacks);
    expect((await getCategoryById(seed.snacks))?.categoryStatus).toBe(true);
  });

  it('bringing back an active category changes nothing', async () => {
    await unarchiveCategory(seed.snacks);
    expect((await getCategoryById(seed.snacks))?.categoryStatus).toBe(true);
  });
});

/**
 * Owner, 29 Nov 2026 (M14b) and 8 Dec 2026 (C20, manual-2026-12 F72): Archived
 * lists every archived category, used or not, so "you can bring it back from
 * Archived" holds. Delete on a category nothing names removes it for good,
 * so a deleted one is never listed there; a used one cannot be deleted.
 */
describe('deleting an unused category (M14b, C20)', () => {
  it('every table with a category column counts as a use (refunds name their expense, so follow it)', () => {
    const naming = Object.values(schema.tables)
      .filter(table => Object.keys(table.columns).includes('category_id'))
      .map(table => table.name)
      .sort();
    expect([...CATEGORY_USERS].sort()).toEqual(naming);
  });

  it('refuses a category an expense, money in, a rule or a budget names, and deletes an unused one', async () => {
    const make = (name: string, kind: 'expense' | 'income' = 'expense') =>
      services.createCategory(name, seed.userId, null, null, kind);
    const byExpense = await make('ByExpense');
    const byRule = await make('ByRule');
    const byBudget = await make('ByBudget');
    const unused = await make('Unused');
    const byIncome = await make('ByIncome', 'income');
    await services.createExpense(seed.userId, 'Lunch', 120, '', byExpense, '2026-11-02T13:00:00');
    await createRule(seed.userId, rule(byRule), today);
    await services.upsertBudget(
      seed.userId,
      500,
      {kind: 'month', yearMonth: '2026-11'},
      {
        budgetType: 'category',
        categoryId: byBudget,
      },
    );
    await services.createIncome(seed.userId, {categoryId: byIncome, amount: 900, date: '2026-11-04', note: ''});
    for (const id of [byExpense, byRule, byBudget, byIncome]) {
      expect(await ruleError(deleteUnusedCategoryById(id))).toBe('inUse');
      expect((await getCategoryById(id))?.categoryStatus).toBe(true);
    }
    expect(await ruleError(deleteUnusedCategoryById(unused))).toBe('accepted');
    expect(await getCategoryById(unused)).toBeNull();
  });

  it('a category whose last entry goes can then be deleted', async () => {
    const lunch = await services.createExpense(seed.userId, 'Lunch', 120, '', seed.snacks, '2026-11-02T13:00:00');
    expect(await ruleError(deleteUnusedCategoryById(seed.snacks))).toBe('inUse');
    await services.deleteExpenseById(lunch);
    expect(await ruleError(deleteUnusedCategoryById(seed.snacks))).toBe('accepted');
    expect(await getCategoryById(seed.snacks)).toBeNull();
  });

  it('keeps the last active income category, unused or not', async () => {
    const salary = defaultIncomeCategoryId(seed.userId);
    expect(await ruleError(deleteUnusedCategoryById(salary))).toBe('lastIncomeCategory');
    expect((await getCategoryById(salary))?.categoryStatus).toBe(true);
    const freelance = await services.createCategory('Freelance', seed.userId, null, null, 'income');
    expect(await ruleError(deleteUnusedCategoryById(freelance))).toBe('accepted');
  });
});
