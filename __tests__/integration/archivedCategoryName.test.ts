/**
 * Launch item A-05 (finding F-DATA-03), end to end. A backup names a category by its name alone,
 * so a round trip can only put each entry back on the category it had if no two categories of a
 * kind share a name. The service now refuses the second one (categoryService 'nameArchived'):
 *
 * 1. data the app can make from 3.0.0 on: archive "Food" with entries, a second "Food" is refused,
 *    and after backup → wipe → restore every entry, budget and rule is on the category it had;
 * 2. a file that already holds both (made by 2.8, or by 3.0 development builds, which allowed it):
 *    what the restore does with it is written down here, so a change to it is a decision.
 *
 * Real LokiJS database; the file goes through JSON, the validator and the upgrader, as on a phone.
 */
import {database} from '../../src/data/database/database';
import type {Category} from '../../src/data/database/models/Category';
import type {Expense} from '../../src/data/database/models/Expense';
import type {Budget} from '../../src/data/database/models/Budget';
import type {RecurringRule} from '../../src/data/database/models/RecurringRule';
import {CURRENT_EXPORT_VERSION} from '../../src/data/backup/export/format';
import {generateUniqueKey} from '../../src/data/backup/export/key';
import {validateExportEnvelope} from '../../src/data/backup/export/validate';
import {upgradeExportData} from '../../src/data/backup/export/upgrader';
import {buildImportPlan} from '../../src/data/backup/import/planner';
import {getAllData} from '../../src/data/services/getService';
import {importAllData} from '../../src/data/services/importService';
import {
  CategoryRuleError,
  createCategory,
  softDeleteCategoryById,
  unarchiveCategory,
  updateCategoryById,
} from '../../src/data/services/categoryService';
import {createRule} from '../../src/data/services/recurringService';
import {defaultAccountId} from '../../src/data/database/defaultAccount';
import * as services from '../harness/services';

/** The backup of what is in the database now, as the file on disk parses. */
const backupNow = async (): Promise<unknown> =>
  JSON.parse(JSON.stringify({key: generateUniqueKey(), version: CURRENT_EXPORT_VERSION, data: await getAllData()}));

const restore = async (file: unknown) => {
  const validation = validateExportEnvelope(file);
  if (!validation.success || !validation.data) {
    throw new Error(validation.error ?? 'the file did not validate');
  }
  return importAllData(upgradeExportData(validation.data));
};

/** `Food` or `Food (archived)` for each category id. */
const labels = async (): Promise<Map<string, string>> =>
  new Map(
    (await database.get<Category>('categories').query().fetch()).map(c => [
      c.id,
      `${c.name}${c.categoryStatus ? '' : ' (archived)'}`,
    ]),
  );

/** Which category every entry, budget and rule is on, by the category's name and state. */
const whereEverythingIs = async (): Promise<Record<string, string[]>> => {
  const label = await labels();
  const on = (categoryId: string | null | undefined): string =>
    label.get(categoryId ?? '') ?? `(none: ${String(categoryId)})`;
  const [expenses, budgets, rules] = await Promise.all([
    database.get<Expense>('expenses').query().fetch(),
    database.get<Budget>('budgets').query().fetch(),
    database.get<RecurringRule>('recurring_rules').query().fetch(),
  ]);
  return {
    expenses: expenses.map(e => `${e.title} → ${on(e.categoryId)}`).sort(),
    budgets: budgets.map(b => `${b.budgetType} ${b.amount} → ${b.categoryId ? on(b.categoryId) : '(overall)'}`).sort(),
    rules: rules.map(r => `${r.title} → ${on(r.categoryId)}`).sort(),
  };
};

beforeEach(async () => {
  await services.deleteAllData();
});

describe('data the app can make: the archived name cannot be taken, so a round trip keeps every entry where it was', () => {
  it('archive "Food" with entries; a second "Food" is refused; backup, wipe, restore: everything is on the category it had', async () => {
    const userId = await services.createUser('Asha', '');
    await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
    const food = await createCategory('Food', userId, 'pizza', '#111111', 'expense');
    const fuel = await createCategory('Fuel', userId, 'fuel', '#222222', 'expense');
    await services.createExpense(userId, 'Lunch', 250, '', food, '2026-11-05T10:00:00');
    await services.createExpense(userId, 'Dinner', 400, '', food, '2026-11-06T20:00:00');
    await services.createExpense(userId, 'Petrol', 900, '', fuel, '2026-11-07T09:00:00');
    await services.upsertBudget(
      userId,
      4000,
      {kind: 'recurring', start: '2026-11'},
      {budgetType: 'category', categoryId: food},
    );
    await createRule(
      userId,
      {
        target: 'expense',
        title: 'Tiffin',
        categoryId: food,
        accountId: defaultAccountId(userId),
        toAccountId: null,
        amount: 1500,
        cadence: 'monthly',
        interval: 1,
        startDate: '2026-12-01',
        endDate: null,
        remindDaysBefore: null,
      },
      '2026-11-08',
    );
    await softDeleteCategoryById(food);

    // The second "Food" is refused, as a new category and as a rename, and names the archived one.
    const refused: unknown = await createCategory('Food', userId, 'pizza', '#333333', 'expense').catch(
      (e: unknown) => e,
    );
    expect(refused).toBeInstanceOf(CategoryRuleError);
    expect(refused).toMatchObject({rule: 'nameArchived', archivedCategoryId: food});
    await expect(updateCategoryById(fuel, 'Food')).rejects.toMatchObject({rule: 'nameArchived'});

    const before = await whereEverythingIs();
    expect(before).toEqual({
      expenses: ['Dinner → Food (archived)', 'Lunch → Food (archived)', 'Petrol → Fuel'],
      budgets: ['category 4000 → Food (archived)'],
      rules: ['Tiffin → Food (archived)'],
    });

    const file = await backupNow();
    await services.deleteAllData();
    const {stats} = await restore(file);

    expect(await whereEverythingIs()).toEqual(before);
    expect(stats.autoCreatedCategories).toBe(0);
    expect([...(await labels()).values()].sort()).toEqual(['Food (archived)', 'Fuel', 'Income']);
    // And a second backup is the first: nothing moved on the way.
    expect(((await backupNow()) as {data: unknown}).data).toEqual((file as {data: unknown}).data);
  });

  it('the way out the refusal offers, bringing the archived one back, also round-trips', async () => {
    const userId = await services.createUser('Asha', '');
    await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
    const food = await createCategory('Food', userId, 'pizza', '#111111', 'expense');
    await services.createExpense(userId, 'Lunch', 250, '', food, '2026-11-05T10:00:00');
    await softDeleteCategoryById(food);
    await unarchiveCategory(food);
    await services.createExpense(userId, 'Dinner', 400, '', food, '2026-11-06T20:00:00');
    const before = await whereEverythingIs();
    const file = await backupNow();
    await services.deleteAllData();
    await restore(file);
    expect(await whereEverythingIs()).toEqual(before);
    expect(before['expenses']).toEqual(['Dinner → Food', 'Lunch → Food']);
  });
});

describe('a file that already holds an archived and an active category of one name (older data)', () => {
  /**
   * What 2.8 and 3.0 development builds could write: "Food" archived with two entries, then a new
   * "Food" with one. The file cannot say which entry was on which: all three say "Food".
   */
  const oldFile = (order: 'archived first' | 'active first'): unknown => {
    const archived = {
      name: 'Food',
      categoryStatus: false,
      icon: 'pizza',
      color: '#111111',
      kind: 'expense',
      sortOrder: 10,
    };
    const active = {
      name: 'Food',
      categoryStatus: true,
      icon: 'cookie',
      color: '#222222',
      kind: 'expense',
      sortOrder: 20,
    };
    const expense = (title: string, amount: number, day: string) => ({
      title,
      amount,
      description: '',
      category: {name: 'Food'},
      date: `${day}T10:00:00`,
    });
    return {
      key: 'zeroAbCdEfGhIjKlMnOp',
      version: 6,
      data: {
        users: [{username: 'Asha', email: ''}],
        categories: order === 'archived first' ? [archived, active] : [active, archived],
        expenses: [
          expense('Old lunch', 250, '2026-09-05'),
          expense('Old dinner', 400, '2026-09-06'),
          expense('New lunch', 300, '2026-11-05'),
        ],
        currencies: [{code: 'INR', symbol: '₹', name: 'Indian Rupee'}],
        debtors: [],
        debts: [],
        budgets: [{amount: 4000, month: 'recurring:2026-09', budgetType: 'category', category: {name: 'Food'}}],
      },
    };
  };

  it.each(['archived first', 'active first'] as const)(
    'documented: every entry and budget lands on the ACTIVE one; the archived one is kept, empty (%s)',
    async order => {
      await restore(oldFile(order));
      expect(await whereEverythingIs()).toEqual({
        expenses: ['New lunch → Food', 'Old dinner → Food', 'Old lunch → Food'],
        budgets: ['category 4000 → Food'],
        rules: [],
      });
      // Both rows survive, each as it was; the archived one has nothing on it any more.
      const food = (await database.get<Category>('categories').query().fetch()).filter(c => c.name === 'Food');
      expect(food.map(c => [c.categoryStatus, c.color]).sort()).toEqual([
        [false, '#111111'],
        [true, '#222222'],
      ]);
      // Totals are unchanged (950 either way); what moves is the split between the two "Food"s.
      const amounts = (await database.get<Expense>('expenses').query().fetch()).map(e => e.amount);
      expect(amounts.reduce((sum, amount) => sum + amount, 0)).toBe(950);
    },
  );

  it('the planner marks the archived twin as the one nothing points at', () => {
    const validation = validateExportEnvelope(oldFile('archived first'));
    if (!validation.success || !validation.data) {
      throw new Error(validation.error ?? 'the file did not validate');
    }
    const plan = buildImportPlan(upgradeExportData(validation.data));
    expect(
      plan.categories.filter(c => c.name === 'Food').map(c => ({status: c.status, referable: c.referable})),
    ).toEqual([
      {status: false, referable: false},
      {status: true, referable: true},
    ]);
  });

  it('after such a restore the clash is still there, and the app adds no third "Food" to it', async () => {
    const {userId} = await restore(oldFile('archived first'));
    await expect(createCategory('Food', userId, null, null, 'expense')).rejects.toMatchObject({rule: 'duplicateName'});
  });
});
