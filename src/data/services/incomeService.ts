import {Q} from '@nozbe/watermelondb';
import type {Clause} from '@nozbe/watermelondb/QueryDescription';
import {database} from '../database/database';
import {prepareReopenPaid} from './recurringService';
import {Income} from '../database/models/Income';
import {RecurringRule} from '../database/models/RecurringRule';
import {assertUserId} from './assertUserId';
import {assertEntryAccount, isUsersActiveAccount, resolveDefaultAccount} from './accountService';
import {isUsersCategoryOfKind} from './categoryKind';
import {periodClauses} from './expenseDateRange';
import {debtDateOnDay, findSettlementOf} from './settlementPair';
import type {Period} from '../../domain/period';
import {compareDateKeys, isCalendarDay, isIsoDay, todayIsoDay} from '../../domain/dates';
import {toMoneyUnits} from '../../domain/money';
import type {IncomeData, IsoDay} from '../../domain/types';

/**
 * Money in (schema v5): its own table, never mixed with expenses (R3, R11).
 * Entered from the Money tab, never from the expense plus. Day precision.
 */

export type IncomeRule = 'amountNotPositive' | 'notADay' | 'notAnIncomeCategory';

/**
 * A write refused because it would store an invalid income. The UI maps `rule` to copy.
 */
export class IncomeRuleError extends Error {
  readonly rule: IncomeRule;
  constructor(rule: IncomeRule) {
    super(`Income rule broken: ${rule}`);
    this.name = 'IncomeRuleError';
    this.rule = rule;
  }
}

/** An income row as SQLite holds it (column names; keep in step with v5Tables.ts). */
interface RawIncomeRow {
  id: string;
  user_id: string;
  category_id: string;
  account_id: string;
  amount: number;
  date: string;
  note: string | null;
  created_at: number;
  updated_at: number;
  /** v6 (P9). */
  recurring_id?: string | null;
}

const toIncomeData = (row: RawIncomeRow): IncomeData | null =>
  isIsoDay(row.date)
    ? {
        id: row.id,
        userId: row.user_id,
        categoryId: row.category_id,
        accountId: row.account_id,
        amount: row.amount,
        date: row.date,
        note: row.note ?? '',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        recurringId: row.recurring_id ?? null,
      }
    : null;

// unsafeFetchRaw is typed any[]; the rows are v5Tables.ts's incomes table.
const fetchIncomeRows = (...clauses: Clause[]): Promise<RawIncomeRow[]> =>
  database
    .get<Income>('incomes')
    .query(...clauses)
    .unsafeFetchRaw();

const assertIncomeFields = async (
  userId: string,
  fields: {amount: number; date: string; categoryId: string},
): Promise<void> => {
  if (!Number.isFinite(fields.amount) || toMoneyUnits(fields.amount) <= 0) {
    throw new IncomeRuleError('amountNotPositive');
  }
  if (!isIsoDay(fields.date)) {
    throw new IncomeRuleError('notADay');
  }
  // The user's own income category: never another user's, never an expense one.
  if (!(await isUsersCategoryOfKind(userId, fields.categoryId, 'income'))) {
    throw new IncomeRuleError('notAnIncomeCategory');
  }
};

export const createIncome = async (
  userId: string,
  input: {
    categoryId: string;
    amount: number;
    date: IsoDay;
    note: string;
    /** The account it came into (3.0); without one, the user's default. Must be active. */
    accountId?: string;
  },
  /** A fixed id, as createExpense's: a replayed outside-the-app entry is saved once. */
  options: {id?: string} = {},
): Promise<string> => {
  assertUserId(userId, 'income');
  let id = '';
  await database.write(async () => {
    if (options.id && (await database.get<Income>('incomes').query(Q.where('id', options.id)).fetchCount()) > 0) {
      id = options.id;
      return;
    }
    await assertIncomeFields(userId, input);
    if (input.accountId !== undefined) {
      await assertEntryAccount(userId, input.accountId);
    }
    const {accountId, prepared} =
      input.accountId === undefined ? await resolveDefaultAccount(userId) : {accountId: input.accountId, prepared: []};
    const income = database.get<Income>('incomes').prepareCreate(i => {
      i.userId = userId;
      i.categoryId = input.categoryId;
      i.accountId = accountId;
      i.amount = input.amount;
      i.date = input.date;
      i.note = input.note;
      if (options.id) {
        i._raw.id = options.id;
      }
    });
    await database.batch([...prepared, income]);
    id = income.id;
  });
  return id;
};

export const updateIncome = async (
  incomeId: string,
  patch: {categoryId?: string; amount?: number; date?: IsoDay; note?: string; accountId?: string},
): Promise<void> => {
  await database.write(async () => {
    const income = await database.get<Income>('incomes').find(incomeId);
    if (patch.accountId !== undefined) {
      await assertEntryAccount(income.userId, patch.accountId, income.accountId);
    }
    await assertIncomeFields(income.userId, {
      amount: patch.amount ?? income.amount,
      date: patch.date ?? income.date,
      categoryId: patch.categoryId ?? income.categoryId,
    });
    // D-M: a let-go settlement's row moves with its money in (amount, day, account).
    const settlement =
      patch.amount !== undefined || patch.date !== undefined || patch.accountId !== undefined
        ? await findSettlementOf(incomeId)
        : null;
    if (settlement !== null && patch.date !== undefined && patch.date > todayIsoDay()) {
      // A debt row is never after today (the debt forms' rule), so neither is its pair.
      throw new IncomeRuleError('notADay');
    }
    const pairedUpdate =
      settlement === null
        ? []
        : [
            settlement.prepareUpdate(d => {
              if (patch.amount !== undefined) {
                d.amount = patch.amount;
              }
              if (patch.date !== undefined) {
                d.date = debtDateOnDay(d.date, patch.date);
              }
              if (patch.accountId !== undefined) {
                d.accountId = patch.accountId;
              }
            }),
          ];
    const updated = income.prepareUpdate(i => {
      if (patch.categoryId !== undefined) {
        i.categoryId = patch.categoryId;
      }
      if (patch.amount !== undefined) {
        i.amount = patch.amount;
      }
      if (patch.date !== undefined) {
        i.date = patch.date;
      }
      if (patch.note !== undefined) {
        i.note = patch.note;
      }
      if (patch.accountId !== undefined) {
        i.accountId = patch.accountId;
      }
    });
    await database.batch(updated, ...pairedUpdate);
  });
};

/** Deletes a money in. A let-go settlement's money in takes its debt row with it, in one batch (D-M). */
export const deleteIncome = async (incomeId: string): Promise<void> => {
  await database.write(async () => {
    const income = await database.get<Income>('incomes').find(incomeId);
    const settlement = await findSettlementOf(incomeId);
    await database.batch(
      income.prepareDestroyPermanently(),
      ...(settlement === null ? [] : [settlement.prepareDestroyPermanently()]),
      // Ruling A11: the entry a Paid made takes the Paid back with it.
      ...(await prepareReopenPaid(income, todayIsoDay())),
    );
  });
};

/**
 * The month's incomes, newest day first, then newest entry first. An index
 * range on (user_id, date), like the expense month read.
 */
export const getIncomesByMonth = async (userId: string, period: Period): Promise<IncomeData[]> => {
  const rows = await fetchIncomeRows(Q.where('user_id', userId), ...periodClauses(period));
  return rows
    .map(toIncomeData)
    .filter((income): income is IncomeData => income !== null)
    .sort((a, b) => compareDateKeys(a.date, b.date, -1) || b.createdAt - a.createdAt);
};

/**
 * The incomes of `from` a copy takes. With `rulesRun` (the screen has Pro, so
 * recurring rules post), not money in that a live rule made: the rule makes
 * this month's on its own day, and a copy would post it twice. A paused or
 * ended rule's rows, and every row without Pro, are copied like any other.
 */
const copyableRows = async (userId: string, from: Period, rulesRun: boolean): Promise<RawIncomeRow[]> => {
  const rows = await fetchIncomeRows(Q.where('user_id', userId), ...periodClauses(from));
  if (!rulesRun || !rows.some(row => row.recurring_id)) {
    return rows;
  }
  const live = await database
    .get<RecurringRule>('recurring_rules')
    .query(Q.where('user_id', userId), Q.where('rule_status', true), Q.where('next_run', Q.notEq(null)))
    .fetch();
  const posting = new Set(live.map(rule => rule.id));
  return rows.filter(row => !row.recurring_id || !posting.has(row.recurring_id));
};

/** How many incomes of `from` "Same as last month" would copy (copyIncomesFromMonth, the same options). */
export const countCopyableIncomes = async (
  userId: string,
  from: Period,
  {rulesRun = false}: {rulesRun?: boolean} = {},
): Promise<number> => (await copyableRows(userId, from, rulesRun)).length;

/**
 * "Same as last month": copies the incomes of period `from` onto the first
 * day of period `to`, keeping category, amount and note. Refuses (returns 0)
 * when `to` already has incomes, so a double tap cannot double a salary.
 *
 * The account (3.0): with `keepAccounts` (the screen has Pro) each copy stays
 * on its source's account while that account is active; otherwise, and
 * always without it, a copy is a new entry and takes the default account,
 * like every new entry a free user makes. Never an archived account.
 * `rulesRun`: see copyableRows.
 */
export const copyIncomesFromMonth = async (
  userId: string,
  from: Period,
  to: Period,
  {keepAccounts = false, rulesRun = false}: {keepAccounts?: boolean; rulesRun?: boolean} = {},
): Promise<number> => {
  assertUserId(userId, 'income');
  const firstOfMonth = to.start;
  if (!isCalendarDay(firstOfMonth)) {
    throw new IncomeRuleError('notADay');
  }
  let copied = 0;
  await database.write(async () => {
    const existing = await fetchIncomeRows(Q.where('user_id', userId), ...periodClauses(to));
    if (existing.length > 0) {
      return;
    }
    const source = await copyableRows(userId, from, rulesRun);
    const {accountId: defaultAccount, prepared} = await resolveDefaultAccount(userId);
    const active = new Set<string>();
    for (const accountId of keepAccounts ? new Set(source.map(row => row.account_id)) : []) {
      if (await isUsersActiveAccount(userId, accountId)) {
        active.add(accountId);
      }
    }
    const copies = source.map(row =>
      database.get<Income>('incomes').prepareCreate(i => {
        i.userId = userId;
        i.categoryId = row.category_id;
        i.accountId = active.has(row.account_id) ? row.account_id : defaultAccount;
        i.amount = row.amount;
        i.date = firstOfMonth;
        i.note = row.note ?? '';
      }),
    );
    await database.batch([...prepared, ...copies]);
    copied = copies.length;
  });
  return copied;
};

/** One income, or null when the id no longer exists (M19). */
export const getIncomeById = async (incomeId: string): Promise<IncomeData | null> => {
  const [row] = await fetchIncomeRows(Q.where('id', incomeId));
  return row ? toIncomeData(row) : null;
};
