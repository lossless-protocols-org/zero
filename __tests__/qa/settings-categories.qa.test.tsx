/**
 * QA 2026-11-22, data and settings, logic layer: Categories (create, edit,
 * order, delete unused, delete used → merge with budgets and rules, the last
 * and Free's single income category, suggestions), the month start day on
 * every period read, week start, the widget's figures against Home's, and Pro
 * data kept (Free projection and "Remove Pro data") on the rich record. Real
 * LokiJS database, services, store and hooks; the entitlement, dialogs and
 * sheets are the harness's stand-ins.
 *
 * Bug ids (references/qa/bugs/data-settings.md) are in the names of it.failing cases.
 */
import {act} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {store} from '../../src/store/store';
import {fetchUserData} from '../../src/store/slices/userIdSlice';
import {fetchCategories} from '../../src/store/slices/categoryDataSlice';
import {database} from '../../src/data/database/database';
import {
  CategoryRuleError,
  countCategoryUses,
  createCategory,
  getAllCategoriesByUserId,
  getCategoryById,
  mergeCategories,
  reorderCategories,
  softDeleteCategoryById,
  updateCategoryById,
} from '../../src/data/services/categoryService';
import {getBudgetsByMonth, upsertBudget} from '../../src/data/services/budgetService';
import {getRules} from '../../src/data/services/recurringService';
import {getMonthSummary} from '../../src/data/services/periodSummaryService';
import {getTrends} from '../../src/data/services/trendsService';
import {countKeptProData, removeProData} from '../../src/data/services/proDataService';
import {getAllUsers} from '../../src/data/services/userService';
import {moveInOrder} from '../../src/domain/categoryOrder';
import {budgetStatus, resolveBudget} from '../../src/domain/budgetMath';
import {periodFor} from '../../src/domain/period';
import {trendMonths} from '../../src/domain/trends';
import {effectivePeriod, effectiveMonthStartDay} from '../../src/pro/monthStart';
import {capsOf} from '../../src/pro/features';
import {leadingBlanks, rotateWeekdays} from '../../src/platform/weekStart';
import {buildWidgetSnapshot} from '../../src/features/widgets/snapshot';
import {useCategory} from '../../src/features/categories/screens/CategoryScreen/useCategory';
import {useCategoryForm} from '../../src/features/categories/hooks/useCategoryForm';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../harness/mocks/dialogs';
import {resetEntitlement} from '../harness/mocks/entitlement';
import {renderHookInApp} from '../harness/render';
import {seedRichRecord, type RichRecord} from './richRecord';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('../../src/ui/context/DialogContext', () => require('../harness/mocks/dialogs').dialogContextMock());
jest.mock('../../src/pro/entitlementStore', () => require('../harness/mocks/entitlement').entitlementStoreMock());

jest.setTimeout(60_000);

const loadStore = async () => {
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCategories());
};

const ruleOf = async (seed: RichRecord, title: string) => (await getRules(seed.userId)).find(r => r.title === title);

/** The category budget in force for a month, as Reports' category rows resolve it. */
const categoryBudget = async (userId: string, categoryId: string, yearMonth: string): Promise<number | null> => {
  const rows = (await getBudgetsByMonth(userId, yearMonth)).filter(
    b => b.budgetType === 'category' && b.categoryId === categoryId,
  );
  return resolveBudget(rows, yearMonth)?.amount ?? null;
};

afterEach(async () => {
  resetDialogs();
  await act(async () => resetEntitlement());
  jest.restoreAllMocks();
});

describe('CAT create, edit, order', () => {
  it('CAT-NEW1 a name is unique per kind, ignoring case and outer spaces; the same word may be both kinds', async () => {
    const seed = await seedRichRecord();
    await expect(createCategory(' food ', seed.userId, null, null, 'expense')).rejects.toEqual(
      new CategoryRuleError('duplicateName'),
    );
    const giftsOut = await createCategory('Gifts', seed.userId, null, null, 'expense');
    const giftsIn = await createCategory('Gifts', seed.userId, null, null, 'income');
    expect(giftsOut).not.toBe(giftsIn);
    // A new one goes last in its kind.
    const names = (await getAllCategoriesByUserId(seed.userId, 'expense')).map(c => c.name);
    expect(names.at(-1)).toBe('Gifts');
  });

  it('CAT-EDIT1 editing saves name, icon and colour; a rename onto another active name is refused', async () => {
    const seed = await seedRichRecord();
    await updateCategoryById(seed.fuel, 'Petrol & diesel', 'fuel', '#00AA00');
    expect(await getCategoryById(seed.fuel)).toEqual(
      expect.objectContaining({name: 'Petrol & diesel', icon: 'fuel', color: '#00AA00'}),
    );
    await expect(updateCategoryById(seed.fuel, 'FOOD')).rejects.toEqual(new CategoryRuleError('duplicateName'));
    expect((await getCategoryById(seed.fuel))?.name).toBe('Petrol & diesel');
  });

  it('CAT-ORDER1 move up, down and to the top among the visible ones, an archived one keeping its place', async () => {
    const seed = await seedRichRecord();
    const gone = await createCategory('Old', seed.userId, null, null, 'expense');
    const shop = await createCategory('Shopping', seed.userId, null, null, 'expense');
    await softDeleteCategoryById(gone);
    const rows = async () =>
      (await getAllCategoriesByUserId(seed.userId, 'expense')).map(c => ({id: c.id, active: c.categoryStatus}));
    const apply = async (id: string, move: 'up' | 'down' | 'top') => {
      const order = moveInOrder(await rows(), id, move);
      if (order) {
        await reorderCategories(seed.userId, 'expense', order);
      }
    };
    const visible = async () =>
      (await getAllCategoriesByUserId(seed.userId, 'expense')).filter(c => c.categoryStatus).map(c => c.name);
    expect(await visible()).toEqual(['Food', 'Fuel', 'Shopping']);
    await apply(shop, 'up'); // jumps over the archived "Old"
    expect(await visible()).toEqual(['Food', 'Shopping', 'Fuel']);
    await apply(seed.fuel, 'top');
    expect(await visible()).toEqual(['Fuel', 'Food', 'Shopping']);
    await apply(seed.fuel, 'down');
    expect(await visible()).toEqual(['Food', 'Fuel', 'Shopping']);
    expect(moveInOrder(await rows(), seed.food, 'up')).toBeNull(); // already first
    expect((await getAllCategoriesByUserId(seed.userId, 'expense')).length).toBe(4); // archived one kept
  });

  it('CAT-SUG1 suggestions leave out names the user already has', async () => {
    await seedRichRecord();
    await loadStore();
    const {result} = await renderHookInApp(() => useCategoryForm());
    const names = result.current.filteredCategories.map(c => c.name);
    expect(names).not.toContain('Food');
    expect(names.length).toBeGreaterThan(0);
  });

  it('CAT-1 a removed (archived) category’s name comes back as a suggestion', async () => {
    const seed = await seedRichRecord();
    // "Transportation" is a default suggestion: add it, never use it, remove it.
    const transport = await createCategory('Transportation', seed.userId, 'bus', '#9E8420', 'expense');
    await softDeleteCategoryById(transport);
    await loadStore();
    const {result} = await renderHookInApp(() => useCategoryForm());
    expect(result.current.filteredCategories.map(c => c.name)).toContain('Transportation');
  });
});

describe('CAT delete', () => {
  it('CAT-DEL1 an unused category is removed after a yes; entries elsewhere are untouched', async () => {
    const seed = await seedRichRecord();
    const spare = await createCategory('Spare', seed.userId, null, null, 'expense');
    await loadStore();
    const {result} = await renderHookInApp(() => useCategory());
    answerNextDialog(true);
    await act(() => result.current.handleDelete(spare));
    expect(dialogsSaid()).toEqual(['warning: category.deleteUnusedConfirm']);
    // Deleted for good, not archived (owner C20, manual-2026-12 F72): it never shows under Archived.
    expect(await getCategoryById(spare)).toBeNull();
  });

  it('CAT-DEL2 a category used only by a budget asks where it should go (it is in use)', async () => {
    const seed = await seedRichRecord();
    const planned = await createCategory('Planned', seed.userId, null, null, 'expense');
    await upsertBudget(
      seed.userId,
      900,
      {kind: 'month', yearMonth: '2026-11'},
      {budgetType: 'category', categoryId: planned},
    );
    expect(await countCategoryUses(planned)).toBe(1);
    await loadStore();
    const show = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
    const {result} = await renderHookInApp(() => useCategory());
    await act(() => result.current.handleDelete(planned));
    expect(show).toHaveBeenCalledWith('category-merge-sheet', expect.anything());
    expect((await getCategoryById(planned))?.categoryStatus).toBe(true);
  });

  it('CAT-MERGE1 merging moves entries, refunds (through their expense), rules and budgets; totals move, Spent does not', async () => {
    const seed = await seedRichRecord();
    // Fuel (Petrol 450.50 with a 50 refund, the Electricity rule) into Food.
    await upsertBudget(
      seed.userId,
      700,
      {kind: 'month', yearMonth: '2026-11'},
      {budgetType: 'category', categoryId: seed.fuel},
    );
    const months = trendMonths('2026-11', 4, 1);
    const before = await getTrends(seed.userId, months);
    const monthsBefore = await Promise.all(months.map(m => getMonthSummary(seed.userId, m.period)));
    await mergeCategories(seed.fuel, seed.food);
    expect(await getCategoryById(seed.fuel)).toBeNull();
    expect((await ruleOf(seed, 'Electricity'))?.categoryId).toBe(seed.food);
    expect(await categoryBudget(seed.userId, seed.food, '2026-11')).toBe(700);
    expect(await countCategoryUses(seed.fuel)).toBe(0);
    const after = await getTrends(seed.userId, months);
    after.forEach((point, i) => {
      const old = before[i];
      const was = (old?.byCategory[seed.food] ?? 0) + (old?.byCategory[seed.fuel] ?? 0);
      expect([point.key, point.byCategory[seed.food] ?? 0, point.byCategory[seed.fuel]]).toEqual([
        point.key,
        was,
        undefined,
      ]);
    });
    expect(await Promise.all(months.map(m => getMonthSummary(seed.userId, m.period)))).toEqual(monthsBefore);
  });

  it('CAT-MERGE2 a month both had a budget for keeps the remaining category’s budget', async () => {
    const seed = await seedRichRecord();
    await upsertBudget(
      seed.userId,
      800,
      {kind: 'month', yearMonth: '2026-10'},
      {budgetType: 'category', categoryId: seed.fuel},
    );
    await mergeCategories(seed.fuel, seed.food);
    expect(await categoryBudget(seed.userId, seed.food, '2026-10')).toBe(5000);
  });

  it('CAT-2 a remaining category’s repeating budget is not replaced by the merged one’s month budget', async () => {
    const seed = await seedRichRecord();
    // Food has 1,000 every month from September (repeating); Fuel has 800 for October only.
    await upsertBudget(
      seed.userId,
      1000,
      {kind: 'recurring', start: '2026-09'},
      {budgetType: 'category', categoryId: seed.food},
    );
    const foodOct = (await getBudgetsByMonth(seed.userId, '2026-10')).find(
      b => b.budgetType === 'category' && b.categoryId === seed.food && b.monthKey.kind === 'month',
    );
    // Clear the record's own October food budget so only the repeating one is in force.
    if (foodOct) {
      await database.write(async () => {
        const row = await database.get('budgets').find(foodOct.id);
        await row.destroyPermanently();
      });
    }
    expect(await categoryBudget(seed.userId, seed.food, '2026-10')).toBe(1000);
    await upsertBudget(
      seed.userId,
      800,
      {kind: 'month', yearMonth: '2026-10'},
      {budgetType: 'category', categoryId: seed.fuel},
    );
    await mergeCategories(seed.fuel, seed.food);
    // Both had a budget for October: Food's stays (thesis section 4, "Merging"; mergeCategories' own rule).
    expect(await categoryBudget(seed.userId, seed.food, '2026-10')).toBe(1000);
  });

  it('CAT-2b repeating budgets: the merged one fills only months the remaining one had none for', async () => {
    const seed = await seedRichRecord();
    const keep = await createCategory('Keep', seed.userId, null, null, 'expense');
    const gone = await createCategory('Gone', seed.userId, null, null, 'expense');
    const other = await createCategory('Other', seed.userId, null, null, 'expense');
    const gone2 = await createCategory('Gone2', seed.userId, null, null, 'expense');
    const plan = (amount: number, start: string, categoryId: string) =>
      upsertBudget(seed.userId, amount, {kind: 'recurring', start}, {budgetType: 'category', categoryId});
    // Keep: 1,000 from November. Gone: 300 from September. Gone's months before November come over.
    await plan(1000, '2026-11', keep);
    await plan(300, '2026-09', gone);
    await mergeCategories(gone, keep);
    expect(await categoryBudget(seed.userId, keep, '2026-08')).toBeNull();
    expect(await categoryBudget(seed.userId, keep, '2026-10')).toBe(300);
    expect(await categoryBudget(seed.userId, keep, '2026-12')).toBe(1000);
    // Other: 1,000 from September. Gone2: 300 from October would win from October on: it goes.
    await plan(1000, '2026-09', other);
    await plan(300, '2026-10', gone2);
    await mergeCategories(gone2, other);
    expect(await categoryBudget(seed.userId, other, '2026-10')).toBe(1000);
    expect(await categoryBudget(seed.userId, other, '2026-12')).toBe(1000);
  });

  it('CAT-MERGE3 two kinds, or one category with itself, cannot merge', async () => {
    const seed = await seedRichRecord();
    await expect(mergeCategories(seed.food, seed.salary)).rejects.toEqual(new CategoryRuleError('notMergeable'));
    await expect(mergeCategories(seed.food, seed.food)).rejects.toEqual(new CategoryRuleError('notMergeable'));
  });

  it('CAT-MERGE4 income categories merge with their money in and rules', async () => {
    const seed = await seedRichRecord();
    const nov = periodFor('2026-09', 1);
    const before = await getMonthSummary(seed.userId, nov);
    await mergeCategories(seed.salary, seed.otherIncome);
    expect((await ruleOf(seed, 'Freelance'))?.categoryId).toBe(seed.otherIncome);
    expect(await getMonthSummary(seed.userId, nov)).toEqual(before);
  });

  it('CAT-INC1 the last income category cannot go; Free’s one listed income category cannot either', async () => {
    const seed = await seedRichRecord();
    await softDeleteCategoryById(seed.salary);
    await expect(softDeleteCategoryById(seed.otherIncome)).rejects.toEqual(new CategoryRuleError('lastIncomeCategory'));
    // Free on a fresh rich record (two income categories): only the primary is listed, and it stays.
    const again = await seedRichRecord();
    await loadStore();
    const {result} = await renderHookInApp(() => useCategory());
    expect(result.current.incomeCategories.map(c => c.id)).toEqual([again.otherIncome]);
    await act(() => result.current.handleDelete(again.otherIncome));
    expect(dialogsSaid()).toEqual(['info: categories.lastIncomeCategory']);
    expect((await getCategoryById(again.otherIncome))?.categoryStatus).toBe(true);
  });
});

describe('SET month start day, week start', () => {
  it('SET-MS1 the stored day applies with Pro only, to every period read', async () => {
    const seed = await seedRichRecord();
    const [user] = await getAllUsers();
    expect(user?.monthStartDay).toBe(25);
    const proCaps = capsOf(true);
    const freeCaps = capsOf(false);
    expect(effectiveMonthStartDay(25, proCaps)).toBe(25);
    expect(effectiveMonthStartDay(25, freeCaps)).toBe(1);
    expect(effectivePeriod('2026-10', 25, proCaps)).toEqual({start: '2026-10-25', next: '2026-11-25'});
    expect(effectivePeriod('2026-10', 25, freeCaps)).toEqual({start: '2026-10-01', next: '2026-11-01'});
    // The salary on 28 Sep is October's money in with the 25th, September's with the 1st.
    const pro = await getMonthSummary(seed.userId, effectivePeriod('2026-09', 25, proCaps));
    const free = await getMonthSummary(seed.userId, effectivePeriod('2026-09', 25, freeCaps));
    expect(pro.received).toBe(80000 + 500 + 7000); // 25 Sep–24 Oct: 28 Sep, 2 Oct, 5 Oct (rule)
    expect(free.received).toBe(7000 + 80000); // September: 5 Sep (rule), 28 Sep
  });

  it('SET-WEEK1 the week start rotates the calendar’s day names', () => {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    expect(rotateWeekdays(names, 'sunday')).toEqual(names);
    expect(rotateWeekdays(names, 'monday')).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(rotateWeekdays(names, 'saturday')).toEqual(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    // 1 Nov 2026 is a Sunday: no blank with Sunday first, six with Monday, one with Saturday.
    expect([leadingBlanks(0, 'sunday'), leadingBlanks(0, 'monday'), leadingBlanks(0, 'saturday')]).toEqual([0, 6, 1]);
  });
});

describe('WID the widget against Home', () => {
  const text = {
    money: (n: number) => `₹${n.toFixed(2)}`,
    spend: (n: number) => `₹${n.toFixed(2)}`,
    today: 'Today',
    addExpense: '+',
    addIncome: '+',
    hidden: '••••',
    left: (a: string) => `${a} left`,
    over: (a: string) => `${a} over`,
    incomeLine: (r: string, _k: number, k: string) => `Received ${r} · Kept ${k}`,
    summary: (m: string, s: string, t: string) => `${m} ${s} ${t}`,
    hiddenSummary: '%@ spending hidden',
    hiddenIncome: 'Money in hidden',
    templates: {left: '', over: '', back: '', received: '', overReceived: '', summary: ''},
  };
  const figures = {
    monthKey: '2026-11',
    todayKey: '2026-11-21',
    monthStartDay: 1,
    monthLabel: 'November',
    locale: 'en-IN',
    spentMonth: 38254.6,
    spentToday: 108,
    received: 150339,
    budget: 40000,
    // The same bills Home's budget card reads (useCommitments): one of 667 still due.
    billsStillDue: 667,
    quick: [],
    incomeCategoryId: null,
    again: [],
    last: null,
    money: null,
    hideAmounts: false,
    now: 0,
  };

  it('WID-1a month, today, money in and kept are Home’s figures', () => {
    const snap = buildWidgetSnapshot(figures, text);
    expect([snap.spentMonth, snap.spentToday, snap.incomeLine]).toEqual([
      '₹38254.60',
      '₹108.00',
      'Received ₹150339.00 · Kept ₹112084.40',
    ]);
  });

  it('WID-1 with Pro and bills still due, the widget’s budget figure is Home’s “Free”', () => {
    // Board a-home: budget 40,000, spent 38,254.60, bills due 667 → Free ₹1,078.40.
    const home = budgetStatus({
      budget: 40000,
      spent: 38254.6,
      spentToday: 108,
      dayOfMonth: 21,
      daysInMonth: 30,
      isCurrentMonth: true,
      billsStillDue: 667,
    });
    expect(home.free).toBe(1078.4);
    const snap = buildWidgetSnapshot(figures, text);
    expect(snap.budget?.text).toBe(`₹${home.free.toFixed(2)} left`);
  });
});

describe('PRO data kept: Free projection and removal', () => {
  it('PRO-KEPT1 a Free install keeps every Pro row and counts it', async () => {
    await seedRichRecord();
    // 1 extra income category; 4 accounts + 4 transfers + 2 checkpoints; 4 rules; the month start day.
    expect(await countKeptProData()).toBe(1 + 10 + 4 + 1);
  });

  it('PRO-KEPT2 “Remove Pro data” changes no Spent or Money in of any month, nor anyone’s debt', async () => {
    const seed = await seedRichRecord();
    const months = trendMonths('2026-11', 5, 1);
    const read = () => Promise.all(months.map(m => getMonthSummary(seed.userId, m.period)));
    const before = await read();
    const counts = async () =>
      Promise.all(
        ['expenses', 'refunds', 'incomes', 'debts', 'budgets'].map(t => database.get(t).query().fetchCount()),
      );
    const rowsBefore = await counts();
    await removeProData();
    expect(await read()).toEqual(before);
    expect(await counts()).toEqual(rowsBefore);
    expect(await countKeptProData()).toBe(0);
    expect((await getAllCategoriesByUserId(seed.userId, 'income')).filter(c => c.categoryStatus).length).toBe(1);
  });
});
