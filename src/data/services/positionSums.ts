import {Q} from '@nozbe/watermelondb';
import type {Clause} from '@nozbe/watermelondb/QueryDescription';
import {database, runsSql} from '../database/database';
import {dayRangeClauses} from './expenseDateRange';
import {
  AFTER_WINDOWS_PER_STATEMENT,
  afterCheckSumsArgs,
  afterCheckSumsSql,
  positionSumsArgs,
  positionSumsSql,
  type AfterWindow,
  type PositionSumsRow,
} from './positionSumsQuery';
import {isBorrowType} from '../../domain/debtType';
import {toMoneyUnits} from '../../domain/money';
import {shiftIsoDay} from '../../domain/dates';
import {isLegacyStamp} from '../../domain/positions';

interface AmountRow {
  amount: number;
  date: string;
}
interface DebtAmountRow extends AmountRow {
  type: string;
}
interface StampedRow extends AmountRow {
  created_at: number;
}

const rowsOf = <T>(table: string, ...clauses: Clause[]): Promise<T[]> =>
  // unsafeFetchRaw is typed any[]; each caller names the columns its table has (schema.ts).
  database
    .get(table)
    .query(...clauses)
    .unsafeFetchRaw();

/** The reference: every row read, each one's units added in JS. jest's LokiJS cannot run SQL. */
const sumsInJs = async (
  userId: string,
  accountId: string,
  after: string | null,
  days: readonly string[],
): Promise<number[]> => {
  const last = days.reduce((latest, day) => (day > latest ? day : latest), days[0] ?? '');
  const range = dayRangeClauses(after, last);
  const own = [Q.where('user_id', userId), Q.where('account_id', accountId), ...range];
  const signed = (rows: readonly AmountRow[], sign: 1 | -1) =>
    rows.map(row => ({day: row.date.slice(0, 10), units: sign * toMoneyUnits(row.amount)}));
  const [expenses, refunds, incomes, sent, received, debts, defaults] = await Promise.all([
    rowsOf<AmountRow>('expenses', ...own),
    rowsOf<AmountRow>('refunds', ...own),
    rowsOf<AmountRow>('incomes', ...own),
    rowsOf<AmountRow>('transfers', Q.where('user_id', userId), Q.where('from_account_id', accountId), ...range),
    rowsOf<AmountRow>('transfers', Q.where('user_id', userId), Q.where('to_account_id', accountId), ...range),
    rowsOf<DebtAmountRow & {account_id: string | null}>('debts', Q.where('user_id', userId), ...range),
    rowsOf<{id: string}>('accounts', Q.where('user_id', userId), Q.where('is_default', true)),
  ]);
  // Every write and the v6 upgrade store a debt's account (H1). A row with none (damaged or
  // foreign data) is read against the default, as the SQL does, so nothing fails on it.
  const isDefault = defaults.some(row => row.id === accountId);
  const ownDebts = debts.filter(row => (row.account_id ? row.account_id === accountId : isDefault));
  const rows = [
    ...signed(expenses, -1),
    ...signed(refunds, 1),
    ...signed(incomes, 1),
    ...signed(sent, -1),
    ...signed(received, 1),
    ...ownDebts.map(row => ({
      day: row.date.slice(0, 10),
      units: (isBorrowType(row.type) ? 1 : -1) * toMoneyUnits(row.amount),
    })),
  ];
  return days.map(day => rows.reduce((sum, row) => (row.day <= day ? sum + row.units : sum), 0));
};

/**
 * Net money into one account over `(after, day]` for each day asked, in
 * units (money in positive). On the device one SQL statement adds them up
 * (positionSumsQuery.ts); the result is the same either way.
 */
export const flowSumsAt = async (
  userId: string,
  accountId: string,
  after: string | null,
  days: readonly string[],
): Promise<number[]> => {
  if (days.length === 0) {
    return [];
  }
  if (!runsSql) {
    return sumsInJs(userId, accountId, after, days);
  }
  const [row] = (await database
    .get('expenses')
    .query(Q.unsafeSqlQuery(positionSumsSql(days.length), positionSumsArgs(userId, accountId, after, days)))
    .unsafeFetchRaw()) as PositionSumsRow[]; // the statement selects s0…s(n−1), all numbers
  return days.map((_, i) => Math.round(row?.[`s${i}`] ?? 0));
};

/** The reference for `afterCheckSumsAt`: the rows of the windows' days read once per table, each one's units added in JS. */
const afterSumsInJs = async (userId: string, accountId: string, windows: readonly AfterWindow[]): Promise<number[]> => {
  const days = windows.map(w => w.day).sort();
  const range = dayRangeClauses(shiftIsoDay(days[0] ?? '', -1), days[days.length - 1] ?? '');
  const own = [Q.where('user_id', userId), Q.where('account_id', accountId), ...range];
  const [expenses, refunds, incomes, sent, received, debts, defaults] = await Promise.all([
    rowsOf<StampedRow>('expenses', ...own),
    rowsOf<StampedRow>('refunds', ...own),
    rowsOf<StampedRow>('incomes', ...own),
    rowsOf<StampedRow>('transfers', Q.where('user_id', userId), Q.where('from_account_id', accountId), ...range),
    rowsOf<StampedRow>('transfers', Q.where('user_id', userId), Q.where('to_account_id', accountId), ...range),
    rowsOf<StampedRow & {type: string; account_id: string | null}>('debts', Q.where('user_id', userId), ...range),
    rowsOf<{id: string}>('accounts', Q.where('user_id', userId), Q.where('is_default', true)),
  ]);
  const isDefault = defaults.some(row => row.id === accountId);
  const ownDebts = debts.filter(row => (row.account_id ? row.account_id === accountId : isDefault));
  const signed = (rows: readonly StampedRow[], sign: 1 | -1) =>
    rows.map(row => ({row, units: sign * toMoneyUnits(row.amount)}));
  const all = [
    ...signed(expenses, -1),
    ...signed(refunds, 1),
    ...signed(incomes, 1),
    ...signed(sent, -1),
    ...signed(received, 1),
    ...ownDebts.map(row => ({row, units: (isBorrowType(row.type) ? 1 : -1) * toMoneyUnits(row.amount)})),
  ];
  return windows.map(w =>
    all.reduce(
      (sum, {row, units}) =>
        row.date.slice(0, 10) === w.day &&
        row.created_at > w.from &&
        row.created_at < w.to &&
        !isLegacyStamp(row.date, row.created_at)
          ? sum + units
          : sum,
      0,
    ),
  );
};

/**
 * Net money into one account (units) of the rows each window holds: dated on
 * its day and made inside its `created_at` range (ruling A1, the rows of a
 * check's day made after it). On the device SQLite adds them up, at most
 * AFTER_WINDOWS_PER_STATEMENT windows a statement; the result is the same either way.
 */
export const afterCheckSumsAt = async (
  userId: string,
  accountId: string,
  windows: readonly AfterWindow[],
): Promise<number[]> => {
  if (windows.length === 0) {
    return [];
  }
  if (!runsSql) {
    return afterSumsInJs(userId, accountId, windows);
  }
  const sums: number[] = [];
  for (let i = 0; i < windows.length; i += AFTER_WINDOWS_PER_STATEMENT) {
    const chunk = windows.slice(i, i + AFTER_WINDOWS_PER_STATEMENT);
    const [row] = (await database
      .get('expenses')
      .query(Q.unsafeSqlQuery(afterCheckSumsSql(chunk.length), afterCheckSumsArgs(userId, accountId, chunk)))
      .unsafeFetchRaw()) as PositionSumsRow[]; // the statement selects w0…w(n−1), all numbers
    sums.push(...chunk.map((_, j) => Math.round(row?.[`w${j}`] ?? 0)));
  }
  return sums;
};
