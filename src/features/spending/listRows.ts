import type {CategoryRef, ExpenseWithCategory, IncomeData, RefundListRow} from '../../domain/types';
import {toSpendRows} from '../../domain/periodMath';

/** Money in for Home's list: the entry and the category it is drawn under (as this tier shows it). */
export interface IncomeListInput {
  income: IncomeData;
  category?: CategoryRef;
}

/**
 * Money in as a row of the month's list (round three, the thesis: Home shows
 * every flow of the month). Its `amount` is 0 so no day's spent figure ever
 * counts it; what came in is `received`.
 */
export interface IncomeListItemRow {
  kind: 'income';
  id: string;
  date: string;
  amount: 0;
  received: number;
  title: string;
  categoryId: string;
  category?: CategoryRef;
  recurringId?: string | null;
  /** The account it came into, for the row's "Money in · Category · Account" line. */
  accountId: string;
  description?: undefined;
}

/**
 * One row of the month's list (2.8): an expense, a refund dated in the
 * period, or (Home, round three) money in. Spend rows are signed
 * (domain/periodMath), so a refund's `amount` is negative here and day
 * headers come out net; money in carries 0 there and its own `received`.
 */
export type ListRow =
  | (ExpenseWithCategory & {kind: 'expense'; refunded: number})
  | (RefundListRow & {kind: 'refund'; description?: undefined})
  | IncomeListItemRow;

export type ExpenseListRow = Extract<ListRow, {kind: 'expense'}>;
export type RefundListItemRow = Extract<ListRow, {kind: 'refund'}>;

/** Money in as list rows: titled by its note, else by its category's name. */
const toIncomeRows = (incomes: readonly IncomeListInput[], nameOf: (category: CategoryRef) => string) =>
  incomes.map(({income, category}): IncomeListItemRow => ({
    kind: 'income',
    id: income.id,
    date: income.date,
    amount: 0,
    received: income.amount,
    title: income.note || (category ? nameOf(category) : ''),
    categoryId: category?.id ?? income.categoryId,
    category,
    recurringId: income.recurringId,
    accountId: income.accountId,
  }));

/** Expenses (each with what came back on it), the period's refunds and its money in, as one list. */
export const toListRows = (
  expenses: readonly ExpenseWithCategory[],
  refunds: readonly RefundListRow[],
  refundedByExpense: Readonly<Record<string, number>>,
  incomes: readonly IncomeListInput[] = [],
  nameOf: (category: CategoryRef) => string = category => category.name,
): ListRow[] => [
  ...toSpendRows(
    expenses.map(e => ({...e, kind: 'expense' as const, refunded: refundedByExpense[String(e.id)] ?? 0})),
    refunds.map(r => ({...r, kind: 'refund' as const})),
  ),
  ...toIncomeRows(incomes, nameOf),
];
