/**
 * A new or renamed category may not take a name an ARCHIVED category of its kind holds (launch
 * item A-05, finding F-DATA-03). A backup names a category by its name alone, so on restore the
 * entries, budgets and rules of an archived "Food" would move to a second, active "Food": totals
 * unchanged, every category figure changed, with no word. The format gets no category key
 * (owner decision in A-02), so the name is refused at the door, with the archived category's id
 * so the screen can offer to bring it back. Real LokiJS database.
 */
import {
  CategoryRuleError,
  createCategory,
  getAllCategoriesByUserId,
  softDeleteCategoryById,
  unarchiveCategory,
  updateCategoryById,
} from '../../../../src/data/services/categoryService';
import {database} from '../../../../src/data/database/database';
import type {Category} from '../../../../src/data/database/models/Category';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';
import * as services from '../../../harness/services';

let seed: AccountsSeed;
let food: string;
beforeEach(async () => {
  seed = await seedAccounts();
  food = await createCategory('Food', seed.userId, 'pizza', '#111111', 'expense');
  await services.createExpense(seed.userId, 'Lunch', 250, '', food, '2026-11-05T10:00:00');
  await softDeleteCategoryById(food);
});

/** The error a write was refused with; fails the test when it was not refused. */
const refusal = async (write: Promise<unknown>): Promise<CategoryRuleError> => {
  const error: unknown = await write.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof CategoryRuleError)) {
    throw new Error(`expected a CategoryRuleError, got ${String(error)}`);
  }
  return error;
};

const names = async (): Promise<string[]> =>
  (await getAllCategoriesByUserId(seed.userId, 'expense')).map(
    c => `${c.name}${c.categoryStatus ? '' : ' (archived)'}`,
  );

describe('creating a category', () => {
  it('refuses the name an archived category of the kind holds, and says which one', async () => {
    const error = await refusal(createCategory('Food', seed.userId, null, null, 'expense'));
    expect(error.rule).toBe('nameArchived');
    expect(error.archivedCategoryId).toBe(food);
    expect(await names()).toEqual(['Snacks', 'Food (archived)']);
  });

  it('ignores case and outer spaces, as the active-name rule does', async () => {
    expect((await refusal(createCategory('  fOOD ', seed.userId, null, null, 'expense'))).rule).toBe('nameArchived');
  });

  it('an active category of that name is still the first thing in the way', async () => {
    expect((await refusal(createCategory('Snacks', seed.userId, null, null, 'expense'))).rule).toBe('duplicateName');
    expect(
      (await refusal(createCategory('Snacks', seed.userId, null, null, 'expense'))).archivedCategoryId,
    ).toBeUndefined();
  });

  it('is not stopped by an archived category of the other kind, or another user’s', async () => {
    await expect(createCategory('Food', seed.userId, null, null, 'income')).resolves.toEqual(expect.any(String));
    const other = await services.createUser('Meera', '');
    await expect(createCategory('Food', other, null, null, 'expense')).resolves.toEqual(expect.any(String));
  });

  it('what the refusal offers works: the archived one comes back, with its entry, and the name is then simply taken', async () => {
    const error = await refusal(createCategory('Food', seed.userId, null, null, 'expense'));
    await unarchiveCategory(error.archivedCategoryId ?? '');
    expect(await names()).toEqual(['Snacks', 'Food']);
    expect((await refusal(createCategory('Food', seed.userId, null, null, 'expense'))).rule).toBe('duplicateName');
  });
});

describe('renaming a category', () => {
  it('refuses a rename onto an archived category’s name', async () => {
    const error = await refusal(updateCategoryById(seed.snacks, 'food'));
    expect(error.rule).toBe('nameArchived');
    expect(error.archivedCategoryId).toBe(food);
    expect(await names()).toEqual(['Snacks', 'Food (archived)']);
  });

  it('refuses renaming an archived category onto an active one’s name: the same pair from the other side', async () => {
    expect((await refusal(updateCategoryById(food, 'Snacks'))).rule).toBe('duplicateName');
    expect(await names()).toEqual(['Snacks', 'Food (archived)']);
  });

  it('refuses renaming an archived category onto another archived one’s name', async () => {
    const fuel = await createCategory('Fuel', seed.userId, null, null, 'expense');
    await softDeleteCategoryById(fuel);
    const error = await refusal(updateCategoryById(fuel, 'Food'));
    expect(error.rule).toBe('nameArchived');
    expect(error.archivedCategoryId).toBe(food);
  });

  it('lets a category keep its own name (an icon or colour edit, a change of case), archived or not', async () => {
    await expect(updateCategoryById(food, 'FOOD', 'cookie', '#222222')).resolves.toBeUndefined();
    await expect(updateCategoryById(seed.snacks, 'Snacks', 'cookie')).resolves.toBeUndefined();
    expect(await names()).toEqual(['Snacks', 'FOOD (archived)']);
  });
});

describe('data from before this rule: an active and an archived category already share a name', () => {
  /** Written straight to the table, as 2.8 allowed and a restore of an old file still does. */
  const addActiveTwin = async (): Promise<string> => {
    let id = '';
    await database.write(async () => {
      const twin = await database.get<Category>('categories').create(c => {
        c.name = 'Food';
        c.kind = 'expense';
        c.sortOrder = 30;
        c.categoryStatus = true;
        c.userId = seed.userId;
        c.icon = 'pizza';
        c.color = '#333333';
      });
      id = twin.id;
    });
    return id;
  };

  it('each can still be edited without a change of name, so nobody is locked out of their own categories', async () => {
    const twin = await addActiveTwin();
    await expect(updateCategoryById(twin, 'Food', 'cookie', '#444444')).resolves.toBeUndefined();
    await expect(updateCategoryById(food, 'Food', 'cookie', '#444444')).resolves.toBeUndefined();
  });

  it('either can be renamed apart, which ends the clash', async () => {
    const twin = await addActiveTwin();
    await expect(updateCategoryById(food, 'Food (old)')).resolves.toBeUndefined();
    expect(await names()).toEqual(['Snacks', 'Food (old) (archived)', 'Food']);
    expect(twin).toEqual(expect.any(String));
  });

  it('the archived one still cannot come back while the active one has the name (as before)', async () => {
    await addActiveTwin();
    expect((await refusal(unarchiveCategory(food))).rule).toBe('duplicateName');
  });
});
