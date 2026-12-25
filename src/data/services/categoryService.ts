import {Q} from '@nozbe/watermelondb';
import {nanoid} from 'nanoid';
import {database} from '../database/database';
import {Category} from '../database/models/Category';
import type {Expense} from '../database/models/Expense';
import type {Income} from '../database/models/Income';
import type {RecurringRule} from '../database/models/RecurringRule';
import type {Budget} from '../database/models/Budget';
import {sanitizeString, DEFAULTS} from '../../domain/sanitize';
import {assertUserId} from './assertUserId';
import type {CategoryData, CategoryKind} from '../../domain/types';
import {getExpenseRowsSince} from './expenseService';
import {CATEGORY_SORT_STEP, sortOrderAt} from '../../domain/categoryOrder';
import {toCategoryKind} from './categoryKind';
import {noteMergedCategory} from '../../platform/widgetPreferences';
import {parseBudgetMonth, resolveBudget} from '../../domain/budgetMath';
import {formatDate, shiftIsoDay} from '../../domain/dates';
import {
  DEFAULT_INCOME_CATEGORY_COLOR,
  DEFAULT_INCOME_CATEGORY_ICON,
  DEFAULT_INCOME_CATEGORY_NAME,
  defaultIncomeCategoryId,
} from '../database/defaultIncomeCategory';
export type {CategoryData};

const toCategoryData = (c: Category): CategoryData => ({
  id: c.id,
  name: c.name,
  kind: toCategoryKind(c.kind),
  categoryStatus: c.categoryStatus,
  userId: c.userId,
  icon: sanitizeString(c.icon, DEFAULTS.icon),
  color: sanitizeString(c.color, DEFAULTS.color),
  sortOrder: c.sortOrder,
});

/** The next sort_order for a new category of this kind: after every existing one. */
const nextSortOrder = async (userId: string, kind: CategoryKind): Promise<number> => {
  const [last] = await database
    .get<Category>('categories')
    .query(Q.where('user_id', userId), Q.where('kind', kind), Q.sortBy('sort_order', Q.desc), Q.take(1))
    .fetch();
  return (last?.sortOrder ?? 0) + CATEGORY_SORT_STEP;
};

/** Two names are the same category name when they match ignoring case and outer spaces (the form's rule). */
const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Throws `duplicateName` when another ACTIVE category of the user and kind
 * already has this name. Backups and the Reports donut key categories by name,
 * so two active "Fuel"s would merge there (B2); the form refuses it first,
 * this makes it a rule (audit 2026-11-08 §4.3). Must run inside a writer.
 *
 * With `archivedToo` (a new category, or a change of name), also throws
 * `nameArchived` when an ARCHIVED one has the name, carrying its id (launch
 * item A-05): a backup names a category by name alone, so on restore the
 * archived one's entries, budgets and rules would move to the new one, with
 * every category figure changed and no word. The screen offers to bring the
 * archived one back instead. An active clash is reported first.
 */
const assertNameFree = async (
  userId: string,
  kind: CategoryKind,
  name: string,
  {exceptId, archivedToo}: {exceptId?: string; archivedToo: boolean},
): Promise<void> => {
  const others = (
    await database.get<Category>('categories').query(Q.where('user_id', userId), Q.where('kind', kind)).fetch()
  ).filter(c => c.id !== exceptId && sameName(c.name, name));
  if (others.some(c => c.categoryStatus)) {
    throw new CategoryRuleError('duplicateName');
  }
  const [archived] = others;
  if (archivedToo && archived) {
    throw new CategoryRuleError('nameArchived', archived.id);
  }
};

/**
 * Creates a new category. Refuses a name another category of the same kind
 * already has (CategoryRuleError): 'duplicateName' for an active one,
 * 'nameArchived' (with its id) for an archived one. Tier-blind (3.0, law L1): how many income
 * categories a tier may add is the Categories screen's to decide, not the data's.
 */
export const createCategory = async (
  name: string,
  userId: string,
  icon: string | null,
  color: string | null,
  kind: CategoryKind,
): Promise<string> => {
  assertUserId(userId, 'category');
  const id = nanoid(24);
  await database.write(async () => {
    await assertNameFree(userId, kind, name, {archivedToo: true});
    const sortOrder = await nextSortOrder(userId, kind);
    await database.get<Category>('categories').create(cat => {
      cat._raw.id = id;
      cat.name = name;
      cat.kind = kind;
      cat.sortOrder = sortOrder;
      cat.categoryStatus = true;
      cat.userId = userId;
      // Always assign string values for consistent Hidden Class shape
      cat.icon = sanitizeString(icon, DEFAULTS.icon);
      cat.color = sanitizeString(color, DEFAULTS.color);
    });
  });
  return id;
};

/** The rule a category write broke. */
type CategoryRule = 'lastIncomeCategory' | 'duplicateName' | 'nameArchived' | 'notMergeable' | 'inUse';

export class CategoryRuleError extends Error {
  readonly rule: CategoryRule;
  /** With 'nameArchived': the archived category that holds the name, for `unarchiveCategory`. */
  readonly archivedCategoryId?: string;
  constructor(rule: CategoryRule, archivedCategoryId?: string) {
    super(`Category rule broken: ${rule}`);
    this.name = 'CategoryRuleError';
    this.rule = rule;
    this.archivedCategoryId = archivedCategoryId;
  }
}

/**
 * Archives a category (sets categoryStatus to false): it leaves the pickers,
 * and every entry and plan that names it stays, with its figures. A used one
 * may be archived as in 2.8 (M14b); `unarchiveCategory` brings it back. The
 * last active income category cannot go: money in always needs somewhere to land.
 */
export const softDeleteCategoryById = async (categoryId: string): Promise<void> => {
  await database.write(async () => {
    const category = await database.get<Category>('categories').find(categoryId);
    if (toCategoryKind(category.kind) === 'income') {
      const activeIncome = await database
        .get<Category>('categories')
        .query(Q.where('user_id', category.userId), Q.where('kind', 'income'), Q.where('category_status', true))
        .fetchCount();
      if (activeIncome <= 1) {
        throw new CategoryRuleError('lastIncomeCategory');
      }
    }
    await category.update(cat => {
      cat.categoryStatus = false;
    });
  });
};

/**
 * Brings an archived category back (M14b): active again, in its old place,
 * with every entry and plan that still names it. Refuses while an active
 * category of its kind has its name (CategoryRuleError 'duplicateName'): two
 * active ones of one name would merge in Reports and backups (B2). An active
 * category is left as it is. Another ARCHIVED category of the name (data from
 * before A-05) is not in the way: bringing one back makes that clash no worse.
 */
export const unarchiveCategory = async (categoryId: string): Promise<void> => {
  await database.write(async () => {
    const category = await database.get<Category>('categories').find(categoryId);
    if (category.categoryStatus) {
      return;
    }
    await assertNameFree(category.userId, toCategoryKind(category.kind), category.name, {
      exceptId: category.id,
      archivedToo: false,
    });
    await category.update(cat => {
      cat.categoryStatus = true;
    });
  });
};

/**
 * The tables whose rows name a category: entries (expenses, money in) and
 * plans (repeating rules, budgets). Every `category_id` column in the schema;
 * a test holds this list to it. Refunds name their expense, so they follow it.
 * @internal test
 */
export const CATEGORY_USERS = ['expenses', 'incomes', 'recurring_rules', 'budgets'] as const;

/**
 * How many entries and plans name this category (thesis P7: a name may be
 * removed only when nothing names it). Refunds name their expense, not a
 * category, so they follow it.
 */
export const countCategoryUses = async (categoryId: string): Promise<number> => {
  const counts = await Promise.all(
    CATEGORY_USERS.map(table => database.get(table).query(Q.where('category_id', categoryId)).fetchCount()),
  );
  return counts.reduce((sum, count) => sum + count, 0);
};

/**
 * Deletes a category for good, only when nothing names it (thesis P7; owner
 * C20, 2026-12-08): Delete on an unused category removes it, so Archived,
 * which lists every archived category, never shows one the user deleted.
 * Refused, with nothing written, when an entry or plan names it ('inUse':
 * merge or archive it instead) or when it is the last active income category.
 * A widget entry still queued for it lands in the first category still there
 * (features/widgets/pendingEntries, "a category deleted since the entry was made").
 */
export const deleteUnusedCategoryById = async (categoryId: string): Promise<void> => {
  await database.write(async () => {
    const category = await database.get<Category>('categories').find(categoryId);
    if (toCategoryKind(category.kind) === 'income' && category.categoryStatus) {
      const activeIncome = await database
        .get<Category>('categories')
        .query(Q.where('user_id', category.userId), Q.where('kind', 'income'), Q.where('category_status', true))
        .fetchCount();
      if (activeIncome <= 1) {
        throw new CategoryRuleError('lastIncomeCategory');
      }
    }
    if ((await countCategoryUses(categoryId)) > 0) {
      throw new CategoryRuleError('inUse');
    }
    await category.destroyPermanently();
  });
};

/**
 * For a merge: says whether one of the merged category's budget rows must go
 * because the remaining category already had a budget where that row starts
 * (thesis section 4, "Merging": the remaining category's budget stays).
 * - Same stored key (month or repeating start): two rows would compete; the
 *   remaining category's row stays.
 * - A month row: goes when the remaining category had a budget in force that
 *   month (a month row or a repeating one).
 * - A repeating row from month S: goes when the remaining category had a
 *   repeating budget in force at S, because moved over it would win from S
 *   on (a later start beats an earlier one). Kept otherwise: the remaining
 *   category's own later repeating rows still win from their start.
 */
const intoBudgetWins = (intoBudgets: readonly Budget[]): ((month: string) => boolean) => {
  const intoRows = intoBudgets.map(budget => ({amount: budget.amount, monthKey: parseBudgetMonth(budget.month)}));
  const intoRepeating = intoRows.filter(row => row.monthKey.kind === 'recurring');
  const intoStored = new Set(intoBudgets.map(budget => budget.month));
  return month => {
    if (intoStored.has(month)) {
      return true;
    }
    const key = parseBudgetMonth(month);
    return key.kind === 'month'
      ? resolveBudget(intoRows, key.yearMonth) !== null
      : resolveBudget(intoRepeating, key.start) !== null;
  };
};

/**
 * Merges two categories of one kind (thesis section 4, "Merging"): every
 * entry and plan that named `fromId` names `intoId`, `fromId` no longer
 * exists, and `intoId` is active again (merging removes any closing mark).
 * Only the totals of the two names change (thesis section 8). A month that
 * the remaining category had a budget for keeps it, a repeating one
 * included (see `intoBudgetWins`); the merged one's plan for that month goes. One writer:
 * all or nothing. Refuses two categories of different users or kinds, or one
 * category twice (CategoryRuleError 'notMergeable').
 */
export const mergeCategories = async (fromId: string, intoId: string): Promise<void> => {
  await database.write(async () => {
    const categories = database.get<Category>('categories');
    const [from] = await categories.query(Q.where('id', fromId)).fetch();
    const [into] = await categories.query(Q.where('id', intoId)).fetch();
    if (!from || !into || from.id === into.id || from.userId !== into.userId || from.kind !== into.kind) {
      throw new CategoryRuleError('notMergeable');
    }
    if (!into.categoryStatus) {
      // Made active again: it must not become a second active category of that name.
      await assertNameFree(into.userId, toCategoryKind(into.kind), into.name, {
        exceptId: into.id,
        archivedToo: false,
      });
    }
    const naming = Q.where('category_id', from.id);
    const [expenses, incomes, rules, budgets, intoBudgets] = await Promise.all([
      database.get<Expense>('expenses').query(naming).fetch(),
      database.get<Income>('incomes').query(naming).fetch(),
      database.get<RecurringRule>('recurring_rules').query(naming).fetch(),
      database.get<Budget>('budgets').query(naming).fetch(),
      database.get<Budget>('budgets').query(Q.where('category_id', into.id)).fetch(),
    ]);
    const keepsIntoBudget = intoBudgetWins(intoBudgets);
    const moved = [...expenses, ...incomes, ...rules].map(row =>
      row.prepareUpdate(r => {
        r.categoryId = into.id;
      }),
    );
    const budgetOps = budgets.map(budget =>
      keepsIntoBudget(budget.month)
        ? budget.prepareDestroyPermanently()
        : budget.prepareUpdate(b => {
            b.categoryId = into.id;
          }),
    );
    await database.batch(
      ...moved,
      ...budgetOps,
      into.prepareUpdate(c => {
        c.categoryStatus = true;
      }),
      from.prepareDestroyPermanently(),
    );
  });
  // A widget entry queued for the merged-away category follows it (pendingEntries).
  noteMergedCategory(fromId, intoId);
};

/**
 * The user's default income category as a prepared create, for a caller's
 * own batch (createUser). Must run inside a writer.
 */
export const prepareDefaultIncomeCategory = (userId: string): Category =>
  database.get<Category>('categories').prepareCreate(cat => {
    cat._raw.id = defaultIncomeCategoryId(userId);
    cat.name = DEFAULT_INCOME_CATEGORY_NAME;
    cat.kind = 'income';
    cat.sortOrder = CATEGORY_SORT_STEP;
    cat.categoryStatus = true;
    cat.userId = userId;
    cat.icon = DEFAULT_INCOME_CATEGORY_ICON;
    cat.color = DEFAULT_INCOME_CATEGORY_COLOR;
  });

/**
 * Repairs the one invariant money in rests on: the user has an ACTIVE income
 * category. Every user gets one where users come from (createUser, the v5
 * upgrade, a restore), so this finds nothing to do; it runs once per session
 * (store/bootstrapSession) as the safety net, and returns true when it HAD to
 * repair, which means some path broke the invariant (the caller logs it).
 *
 * When every income category is archived (a backup from a build before the
 * planner reactivated it), the first is made active again; when there is
 * none, the default is created. Check and write are one writer, so two calls
 * cannot both seed (audit 2026-11-08 §3.4, §3.5, §4.1).
 */
export const ensureIncomeCategory = async (userId: string): Promise<boolean> => {
  assertUserId(userId, 'category');
  let repaired = false;
  await database.write(async () => {
    const existing = await database
      .get<Category>('categories')
      .query(Q.where('user_id', userId), Q.where('kind', 'income'), Q.sortBy('sort_order', Q.asc))
      .fetch();
    const [first] = existing;
    if (first && existing.some(category => category.categoryStatus !== false)) {
      return;
    }
    repaired = true;
    if (first) {
      await first.update(category => {
        category.categoryStatus = true;
      });
      return;
    }
    await database.batch(prepareDefaultIncomeCategory(userId));
  });
  return repaired;
};

/**
 * Stores a new order for one kind's categories: `orderedIds` top to bottom,
 * every id of that kind for the user. One batch.
 */
export const reorderCategories = async (
  userId: string,
  kind: CategoryKind,
  orderedIds: readonly string[],
): Promise<void> => {
  await database.write(async () => {
    const categories = await database
      .get<Category>('categories')
      .query(Q.where('user_id', userId), Q.where('kind', kind))
      .fetch();
    const byId = new Map(categories.map(c => [c.id, c]));
    if (orderedIds.length !== categories.length || orderedIds.some(id => !byId.has(id))) {
      throw new Error('reorderCategories: the order must list every category of the kind exactly once');
    }
    const updates = orderedIds.flatMap((id, index) => {
      const category = byId.get(id);
      const sortOrder = sortOrderAt(index);
      return category && category.sortOrder !== sortOrder
        ? [
            category.prepareUpdate(c => {
              c.sortOrder = sortOrder;
            }),
          ]
        : [];
    });
    await database.batch(updates);
  });
};

/**
 * Updates a category by ID. A change of name is refused when another category
 * of the kind has the new one (CategoryRuleError): 'duplicateName' for an
 * active one, 'nameArchived' for an archived one (A-05), whether the renamed
 * category is itself active or archived. A category keeping its own name (an
 * icon or colour edit, a change of case) is held only to the active-name rule,
 * and only while it is active, as before: data from before A-05 may already
 * hold an active and an archived category of one name, and both stay editable.
 */
export const updateCategoryById = async (
  categoryId: string,
  newName?: string,
  newIcon?: string,
  newColor?: string,
): Promise<void> => {
  await database.write(async () => {
    const category = await database.get<Category>('categories').find(categoryId);
    if (newName !== undefined) {
      const renamed = !sameName(category.name, newName);
      if (renamed || category.categoryStatus !== false) {
        await assertNameFree(category.userId, toCategoryKind(category.kind), newName, {
          exceptId: category.id,
          archivedToo: renamed,
        });
      }
    }
    await category.update(cat => {
      if (newName !== undefined) {
        cat.name = newName;
      }
      if (newIcon !== undefined) {
        cat.icon = sanitizeString(newIcon, DEFAULTS.icon);
      }
      if (newColor !== undefined) {
        cat.color = sanitizeString(newColor, DEFAULTS.color);
      }
    });
  });
};

/**
 * The user's categories of one kind (active and archived), in the order the
 * user sees them. Every category read names a kind (R5): expense categories
 * and income categories never mix in a list.
 */
export const getAllCategoriesByUserId = async (userId: string, kind: CategoryKind): Promise<CategoryData[]> => {
  const categories = await database
    .get<Category>('categories')
    .query(Q.where('user_id', userId), Q.where('kind', kind), Q.sortBy('sort_order', Q.asc))
    .fetch();
  return categories.map(toCategoryData);
};

/** One category (active or not), or null when the id no longer exists (M19). */
export const getCategoryById = async (categoryId: string): Promise<CategoryData | null> => {
  const [category] = await database.get<Category>('categories').query(Q.where('id', categoryId)).fetch();
  return category ? toCategoryData(category) : null;
};

/** How far back "most used" looks for the quick-add chips (2.8). */
const QUICK_WINDOW_DAYS = 90;

/** The first day ('YYYY-MM-DD', local) of the quick-category window ending at `now`. */
export const quickWindowStart = (now: Date): string => {
  return shiftIsoDay(formatDate(now), -QUICK_WINDOW_DAYS);
};

/**
 * Active categories, most used first (`usedCategoryIds`: one id per expense in
 * the window), then the user's own order. Pure; shared by the quick-add sheet
 * and the widget snapshot, which reads the rows itself.
 */
export const rankQuickCategories = (
  categories: readonly CategoryData[],
  usedCategoryIds: Iterable<string>,
): CategoryData[] => {
  const uses = new Map<string, number>();
  for (const id of usedCategoryIds) {
    uses.set(id, (uses.get(id) ?? 0) + 1);
  }
  // A stable sort keeps the user's own order among equally used categories.
  return categories
    .filter(c => c.categoryStatus !== false)
    .sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
};

/**
 * The expense categories to offer first for a quick add (widget chips, the
 * quick-add sheet, launcher shortcuts): active ones, most used in the last
 * 90 days first, then the user's own order. `now` is injectable for tests.
 */
export const getQuickCategories = async (userId: string, now: Date = new Date()): Promise<CategoryData[]> => {
  const [categories, rows] = await Promise.all([
    getAllCategoriesByUserId(userId, 'expense'),
    getExpenseRowsSince(userId, quickWindowStart(now)),
  ]);
  return rankQuickCategories(
    categories,
    rows.map(row => row.categoryId),
  );
};

/** Emits after every write to categories (a rename or a new one changes the chips). */
export const observeCategoryChanges = () => database.withChangesForTables(['categories']);
