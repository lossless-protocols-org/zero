import {shiftIsoDay} from '../../domain/dates';

/**
 * One account's net money in, summed by SQLite (plan P8 exit gate: a balance
 * in 20 ms on the Moto). Reading every row of an account never reconciled
 * (the default Cash on the 10k seed: about 5,500 expenses) into JS took
 * 174 ms there; SQLite adds the same units and returns one number per day
 * asked. Kept free of the database import, so the bun:sqlite suite runs this
 * exact SQL against the seed and the replay (positionSums.bun.test.ts).
 *
 * The rules are netWorthService's, in SQL:
 * - money is added in units of 10⁻⁴ (`round(amount * 10000)`, as
 *   domain/money.toMoneyUnits; amounts are stored positive, so SQLite's
 *   half-away-from-zero and Math.round's half-up agree), and `total` of
 *   integer-valued doubles is exact up to 2⁵³;
 * - in: refunds, incomes, transfers to the account, borrowings through it;
 *   out: expenses, transfers from it, lendings through it (domain/debtType:
 *   a type that starts with "borrow", any case, is a borrowing; stored types
 *   are already 'Borrow' or 'Lend');
 * - a row counts on the day its date string starts with, as every range
 *   query in the app does;
 * - `_status is not 'deleted'` on every table (WatermelonDB adds it to its
 *   own queries, never to raw SQL);
 * - a debt row names the account the money moved through: every write
 *   stores one, the default when none is chosen, and the v6 upgrade stamped
 *   older rows (audit 2026-11-29 H1). A row with none (damaged data) is read
 *   against the user's default account, as the JS twin does, so it never
 *   fails; the two twins are run on the same rows in
 *   __tests__/integration/positionSumsTwins.test.ts.
 *
 * Column `s<i>` is the sum over rows dated after `after` and on or before `days[i]`.
 */

const UNITS = 'round(amount * 10000)';

const part = (table: string, accountColumn: string, units: string): string =>
  `select date, ${units} as units from ${table}` +
  ` where user_id is ? and ${accountColumn} is ? and date >= ? and date < ? and _status is not 'deleted'`;

/** A debt's account: its own, else (damaged data only) the user's default. The subquery runs only for such a row. */
const DEBT_ACCOUNT =
  "coalesce(nullif(account_id, ''), (select a.id from accounts a where a.user_id = debts.user_id" +
  " and a.is_default = 1 and a._status is not 'deleted' limit 1))";

const PARTS = [
  part('expenses', 'account_id', `-${UNITS}`),
  part('refunds', 'account_id', UNITS),
  part('incomes', 'account_id', UNITS),
  part('transfers', 'from_account_id', `-${UNITS}`),
  part('transfers', 'to_account_id', UNITS),
  part('debts', DEBT_ACCOUNT, `case when lower(trim(type)) like 'borrow%' then ${UNITS} else -${UNITS} end`),
];

/** The statement for `count` days asked (one column each). */
export const positionSumsSql = (count: number): string => {
  const columns = Array.from({length: count}, (_, i) => `total(case when date < ? then units end) as s${i}`);
  return `select ${columns.join(', ')} from (${PARTS.join(' union all ')})`;
};

/**
 * Its arguments: each column's bound (the day after the day asked, since a
 * date with a time sorts after its bare day), then each part's user, account
 * and range. `after` null: from the beginning ('' sorts before every date).
 */
export const positionSumsArgs = (
  userId: string,
  accountId: string,
  after: string | null,
  days: readonly string[],
): string[] => {
  const ends = days.map(day => shiftIsoDay(day, 1));
  const from = after === null ? '' : shiftIsoDay(after, 1);
  const to = ends.reduce((latest, end) => (end > latest ? end : latest), from);
  return [...ends, ...PARTS.flatMap(() => [userId, accountId, from, to])];
};

/**
 * Ruling A1 (fix run F1): a check made on its own day is the balance when it
 * was made, so the rows of its day made after it count after it. One window
 * per such check, as domain/positions.madeAfterWindow gives it: the check's
 * day and the open `created_at` range (made after it, before the next day
 * began on the device's clock). The bounds are worked out in JS, so the SQL
 * never reads a time zone and cannot disagree with the oracle.
 */
export interface AfterWindow {
  day: string;
  from: number;
  to: number;
}

/** The most windows one statement takes: 6 parts × 6 arguments each, under SQLite's 999 limit. */
export const AFTER_WINDOWS_PER_STATEMENT = 25;

/**
 * A row's legacy stamp, as the v5 upgrade wrote it (v5Backfill FROM_DATE without its fallback) and
 * domain/isoEpoch computes it: never "made after" a check (ruling A1, positions.isLegacyStamp).
 */
const LEGACY_STAMP = "cast(strftime('%s', substr(date, 1, 19)) as integer) * 1000";

const afterPart = (table: string, accountColumn: string, units: string, window: number): string =>
  `select ${window} as w, ${units} as units from ${table}` +
  ` where user_id is ? and ${accountColumn} is ? and date >= ? and date < ? and created_at > ? and created_at < ?` +
  ` and created_at is not ${LEGACY_STAMP}` +
  " and _status is not 'deleted'";

const AFTER_PARTS: ReadonlyArray<readonly [string, string, string]> = [
  ['expenses', 'account_id', `-${UNITS}`],
  ['refunds', 'account_id', UNITS],
  ['incomes', 'account_id', UNITS],
  ['transfers', 'from_account_id', `-${UNITS}`],
  ['transfers', 'to_account_id', UNITS],
  ['debts', DEBT_ACCOUNT, `case when lower(trim(type)) like 'borrow%' then ${UNITS} else -${UNITS} end`],
];

/** The statement for `count` windows (column `w<i>`: the net money of window i's rows), each part one index range on one day. */
export const afterCheckSumsSql = (count: number): string => {
  const columns = Array.from({length: count}, (_, i) => `total(case when w = ${i} then units end) as w${i}`);
  const parts = Array.from({length: count}, (_, i) =>
    AFTER_PARTS.map(([table, column, units]) => afterPart(table, column, units, i)),
  ).flat();
  return `select ${columns.join(', ')} from (${parts.join(' union all ')})`;
};

/** Its arguments: per window, per part, the user, the account, the day's bounds and the created_at bounds. */
export const afterCheckSumsArgs = (
  userId: string,
  accountId: string,
  windows: readonly AfterWindow[],
): Array<string | number> =>
  windows.flatMap(w => AFTER_PARTS.flatMap(() => [userId, accountId, w.day, shiftIsoDay(w.day, 1), w.from, w.to]));

/** The row SQLite returns: `s0`, `s1`, … as numbers. */
export type PositionSumsRow = Record<string, number | null>;
