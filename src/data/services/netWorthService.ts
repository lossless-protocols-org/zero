import {Q} from '@nozbe/watermelondb';
import type {Clause} from '@nozbe/watermelondb/QueryDescription';
import {database} from '../database/database';
import {Account} from '../database/models/Account';
import {dayRangeClauses} from './expenseDateRange';
import {afterCheckSumsAt, flowSumsAt} from './positionSums';
import {getDayRangeSummary} from './periodSummaryService';
import {isBorrowType} from '../../domain/debtType';
import {fromMoneyUnits, toMoneyUnits} from '../../domain/money';
import {
  checkpointKindFor,
  personBalanceUnits,
  personPeriodOf,
  toAccountType,
  toCheckpointKind,
  type AccountType,
} from '../../domain/accounts';
import type {CheckpointKind} from '../../domain/types';
import {
  anchorOn,
  articulationOf,
  balanceOn,
  compareCheckpoints,
  effectiveGap,
  endOfDayUnits,
  gapsOf,
  linesOf,
  movementOf,
  netWorthOf,
  openingAtStart,
  isFormStartingCount,
  isInsideCount,
  isLegacyStamp,
  countsAfterCheck,
  madeAfterWindow,
  standingOf,
  startOfLocalDay,
  startingCountId,
  type AccountMovement,
  type CheckpointPoint,
  type FlowsBetween,
  type NetWorthLines,
  type Opening,
} from '../../domain/positions';
import {compareDateKeys, shiftIsoDay} from '../../domain/dates';

/**
 * The second seam between the two books (ZERO_SYSTEM_DESIGN.md §2.1, P7):
 * account balances, net worth and the articulation, from the database. With
 * periodSummaryService the only module that reads more than one fact table.
 * The rules are domain/positions'; this reads the rows they need.
 *
 * A balance reads the account's latest checkpoint on or before the day, then
 * every row after it: each fact table is one range on its (user_id,
 * account_id, date) index (schema v6). Tier-blind like every service: a free
 * user's balances exist; whether to show them is the screen's business.
 */

/** One account and its balance at the end of a day. Major units. */
export interface AccountBalance {
  accountId: string;
  name: string;
  type: AccountType;
  balance: number;
  /** The day of the checkpoint the balance starts from; null when it starts from the opening balance. */
  anchorDate: string | null;
  isDefault: boolean;
  /** False when archived: still counted in net worth, no longer offered for new entries. */
  active: boolean;
  sortOrder: number;
  icon: string;
  color: string;
  /** The user's own label, '' when none. No sum reads it. */
  kind: string;
}

export interface NetWorth {
  total: number;
  lines: NetWorthLines;
  accounts: AccountBalance[];
}

/**
 * Why net worth changed (thesis Result 4, R16) over the days after `after`
 * up to `upTo`, in major units; `holds` is decided in exact units.
 * change = received − spent + revaluations + adjustments.
 */
export interface PeriodArticulation {
  netWorthChange: number;
  received: number;
  spent: number;
  kept: number;
  revaluations: number;
  adjustments: number;
  /** Gross Unexplained (thesis S6). */
  grossAdjustments: number;
  /** Moves between two accounts in the period: their count and their amounts added. They change no line above. */
  moveCount: number;
  moveTotal: number;
  holds: boolean;
}

/**
 * One account (or person) over a period (thesis F7): the balance at both ends
 * and why it changed. end − start = received − spent + moves + revaluations +
 * adjustments, where moves are money in from other accounts less money out to
 * them. Major units. `after` null: since the start, and `opening` is then the
 * Opening amount (in no period otherwise, so 0).
 */
export interface AccountPeriod {
  start: number;
  end: number;
  opening: number;
  received: number;
  spent: number;
  moves: number;
  revaluations: number;
  adjustments: number;
  grossAdjustments: number;
}

// Raw row shapes (column names; keep in step with schema.ts, v5Tables.ts, v6Tables.ts).
interface AmountRow {
  amount: number;
  date: string;
}
interface RawCheckpointRow {
  id: string;
  balance: number;
  date: string;
  kind: string;
  created_at: number;
}
interface RawDebtRow {
  amount: number;
  date: string;
  type: string;
  debtor_id: string;
  account_id: string | null;
}

const rowsOf = <T>(table: string, ...clauses: Clause[]): Promise<T[]> =>
  // unsafeFetchRaw is typed any[]; each caller names the columns its table has (schema.ts).
  database
    .get(table)
    .query(...clauses)
    .unsafeFetchRaw();

/**
 * `FlowsBetween` over sums read for `(windowAfter, day]` at each breakpoint
 * day. Asking about a range that does not start at the window or at a
 * breakpoint is a programming error, not a zero: it would silently drop
 * money, so it throws.
 */
const flowsAt = async (
  userId: string,
  accountId: string,
  windowAfter: string | null,
  breakpoints: readonly string[],
): Promise<FlowsBetween> => {
  const days = [...new Set(breakpoints)].sort();
  const sums = await flowSumsAt(userId, accountId, windowAfter, days);
  const prefix = new Map(days.map((day, i) => [day, sums[i] ?? 0]));
  const at = (day: string | null): number => {
    if (day === windowAfter) {
      return 0;
    }
    const found = day === null ? undefined : prefix.get(day);
    if (found === undefined) {
      throw new Error(`Flows asked at ${day ?? 'the beginning'}, read only after ${windowAfter ?? 'the beginning'}`);
    }
    return found;
  };
  return (after, upTo) => (after !== null && after >= upTo ? 0 : at(upTo) - at(after));
};

/** The account's counts that stand, and of them the ones the screen lists (the starting count only when it has a gap). */
const listedCountsOf = (
  ordered: readonly CheckpointPoint[],
): {standing: CheckpointPoint[]; listed: CheckpointPoint[]} => {
  const standing = standingOf(ordered);
  return {standing, listed: standing.filter((c, index) => index > 0 || !isFormStartingCount(c.id))};
};

/**
 * The account's counts in `compareCheckpoints` order. A starting count with a
 * day is a count too (thesis Rule 3, "Starting count"): it stands on its day
 * like any Check balance, so a count dated earlier cannot unseat it, and S7
 * names its day. It sorts before every Check balance of its own day (one made
 * on that day was made after the account), so such a check stands over it.
 * `without`: a check left out, as Check balance reads the record a check
 * being edited is measured against (the check is not part of its own record).
 */
const checkpointsOf = async (userId: string, account: Account, without?: string): Promise<CheckpointPoint[]> => {
  const rows = (
    await rowsOf<RawCheckpointRow>('checkpoints', Q.where('user_id', userId), Q.where('account_id', account.id))
  ).filter(row => row.id !== without);
  const points: CheckpointPoint[] = rows.map(row => ({
    id: row.id,
    date: row.date,
    balanceUnits: toMoneyUnits(row.balance),
    createdAt: row.created_at,
    kind: toCheckpointKind(row.kind),
  }));
  if (account.openingDate) {
    points.push({
      id: startingCountId(account.id),
      date: account.openingDate,
      balanceUnits: toMoneyUnits(account.openingBalance),
      // First of its day, but made with the account: A1 reads it as a check made then (F1 follow-up).
      createdAt: Number.MIN_SAFE_INTEGER,
      madeAt: account.createdAt.getTime(),
      kind: checkpointKindFor(toAccountType(account.type)),
    });
  }
  return withAfterUnits(userId, account.id, points.sort(compareCheckpoints));
};

/**
 * Ruling A1: each standing count made on its own day takes the net money of
 * the rows of its day made after it (`afterUnits`), so every rule in
 * domain/positions reads it at the end of its day. One read only when such a
 * count exists; a count set aside on its day is never an anchor and needs none.
 */
const withAfterUnits = async (
  userId: string,
  accountId: string,
  ordered: CheckpointPoint[],
): Promise<CheckpointPoint[]> => {
  const windows = standingOf(ordered).flatMap(c => {
    const window = madeAfterWindow(c);
    return window ? [{id: c.id, window}] : [];
  });
  if (windows.length === 0) {
    return ordered;
  }
  const sums = await afterCheckSumsAt(
    userId,
    accountId,
    windows.map(w => w.window),
  );
  const afterOf = new Map(windows.map((w, i) => [w.id, sums[i] ?? 0]));
  return ordered.map(c => (afterOf.has(c.id) ? {...c, afterUnits: afterOf.get(c.id)} : c));
};

/**
 * The account's Opening amount, dated at the start (thesis Rule 3, §19 G1).
 * An account with a starting count as of a day: its earliest standing count
 * by day is its starting count ("Starting count"; usually the one the form
 * states, or a Check balance dated before it), and the Opening is that count
 * less what the entries had done by the end of its day, so that count's gap
 * is Opening's and never Unexplained or Value change. With no day the count
 * is at the start and is the amount. `ordered` is `checkpointsOf(account)`.
 */
const openingOf = async (userId: string, account: Account, ordered: readonly CheckpointPoint[]): Promise<Opening> => {
  const count = toMoneyUnits(account.openingBalance);
  const earliest = account.openingDate ? standingOf(ordered)[0] : undefined;
  if (!earliest) {
    return {units: count};
  }
  const [upToDay] = await flowSumsAt(userId, account.id, null, [earliest.date]);
  return {units: openingAtStart(endOfDayUnits(earliest), upToDay ?? 0)};
};

/** Balance in units and its anchor, reading only the rows after the anchor. */
const balanceUnitsOf = async (
  userId: string,
  account: Account,
  asOf: string,
  without?: string,
): Promise<{units: number; anchorDate: string | null}> => {
  const ordered = await checkpointsOf(userId, account, without);
  const anchorDate = anchorOn(ordered, asOf)?.date ?? null;
  const flows = await flowsAt(userId, account.id, anchorDate, [asOf]);
  return {units: balanceOn(ordered, await openingOf(userId, account, ordered), flows, asOf), anchorDate};
};

const accountsOf = (userId: string): Promise<Account[]> =>
  database.get<Account>('accounts').query(Q.where('user_id', userId), Q.sortBy('sort_order', Q.asc)).fetch();

const toAccountBalance = (account: Account, units: number, anchorDate: string | null): AccountBalance => ({
  accountId: account.id,
  name: account.name,
  type: toAccountType(account.type),
  balance: fromMoneyUnits(units),
  anchorDate,
  isDefault: account.isDefault,
  active: account.accountStatus,
  sortOrder: account.sortOrder,
  icon: account.icon,
  color: account.color,
  kind: account.kind ?? '',
});

/**
 * One account's balance at the end of `asOf`. Throws when the account is not the user's.
 * `withoutCheck`: as if that check were not there (checkpointsOf).
 */
export const getAccountBalance = async (
  userId: string,
  accountId: string,
  asOf: string,
  withoutCheck?: string,
): Promise<AccountBalance> => {
  const [account] = await database
    .get<Account>('accounts')
    .query(Q.where('id', accountId), Q.where('user_id', userId))
    .fetch();
  if (!account) {
    throw new Error(`No account ${accountId} for this user`);
  }
  const {units, anchorDate} = await balanceUnitsOf(userId, account, asOf, withoutCheck);
  return toAccountBalance(account, units, anchorDate);
};

/**
 * F114 (ruling A1): whether a row dated `date` and made at `createdAt` is in
 * the account's balance at the end of `asOf`; false when a count holds it.
 * Throws when the account is not the user's.
 */
export const countsInBalance = async (
  userId: string,
  accountId: string,
  row: {date: string; createdAt: number},
  asOf: string,
): Promise<boolean> => {
  const [account] = await database
    .get<Account>('accounts')
    .query(Q.where('id', accountId), Q.where('user_id', userId))
    .fetch();
  if (!account) {
    throw new Error(`No account ${accountId} for this user`);
  }
  return !isInsideCount(await checkpointsOf(userId, account), row, asOf);
};

/** When a move (a transfer or a debt row) was made, epoch ms; null when it is gone. */
export const madeAtOf = async (table: 'transfers' | 'debts', id: string): Promise<number | null> => {
  const [row] = await rowsOf<{created_at: number}>(table, Q.where('id', id));
  return row?.created_at ?? null;
};

/** Each person's net debt in units dated on or before `asOf` (positive: you owe them). */
const netDebtUnitsByPerson = (debts: readonly RawDebtRow[], asOf: string): number[] => {
  const byPerson = new Map<string, number>();
  for (const row of debts) {
    if (row.date.slice(0, 10) <= asOf) {
      const units = (isBorrowType(row.type) ? 1 : -1) * toMoneyUnits(row.amount);
      byPerson.set(row.debtor_id, (byPerson.get(row.debtor_id) ?? 0) + units);
    }
  }
  return [...byPerson.values()];
};

const debtsUpTo = (userId: string, asOf: string): Promise<RawDebtRow[]> =>
  rowsOf<RawDebtRow>('debts', Q.where('user_id', userId), ...dayRangeClauses(null, asOf));

const toMajorLines = (lines: NetWorthLines): NetWorthLines => ({
  cashAndBank: fromMoneyUnits(lines.cashAndBank),
  investments: fromMoneyUnits(lines.investments),
  owedToYou: fromMoneyUnits(lines.owedToYou),
  youOwe: fromMoneyUnits(lines.youOwe),
});

/**
 * Net worth at the end of `asOf` (R8): every account's balance, archived ones
 * included (archiving hides an account, it does not spend its money), plus
 * what people owe you, less what you owe. With the four lines and each account.
 */
export const getNetWorth = async (userId: string, asOf: string): Promise<NetWorth> => {
  const [accounts, debts] = await Promise.all([accountsOf(userId), debtsUpTo(userId, asOf)]);
  const balances = await Promise.all(accounts.map(account => balanceUnitsOf(userId, account, asOf)));
  const lines = linesOf(
    accounts.map((account, i) => ({type: toAccountType(account.type), balanceUnits: balances[i]?.units ?? 0})),
    netDebtUnitsByPerson(debts, asOf),
  );
  return {
    total: fromMoneyUnits(netWorthOf(lines)),
    lines: toMajorLines(lines),
    accounts: accounts.map((account, i) =>
      toAccountBalance(account, balances[i]?.units ?? 0, balances[i]?.anchorDate ?? null),
    ),
  };
};

/**
 * R16 for the days `from` to `to` inclusive ('YYYY-MM-DD'): the change in net
 * worth from the end of the day before `from` to the end of `to`, and its
 * causes. Each account is read from its last checkpoint before the period
 * (or from the beginning), once, so the balances at both ends and every gap
 * come from the same rows.
 */
/** One account's movement over `(after, to]`, read from its last checkpoint before the period (or the beginning). */
const movementIn = async (
  userId: string,
  account: Account,
  ordered: CheckpointPoint[],
  after: string,
  to: string,
): Promise<AccountMovement> => {
  // Rows from the start balance's anchor on: every gap in the period and both ends need nothing earlier.
  const windowAfter = anchorOn(ordered, after)?.date ?? null;
  // Every day a balance or a gap is asked at: both ends, and each checkpoint in the period.
  const inPeriod = ordered.filter(c => c.date > after && c.date <= to).map(c => c.date);
  const flows = await flowsAt(userId, account.id, windowAfter, [after, to, ...inPeriod]);
  return movementOf(ordered, await openingOf(userId, account, ordered), flows, after, to);
};

/**
 * What balances set by hand explained in the days `from` to `to` on cash,
 * bank and every other account but investments: money the entries do not
 * account for (ZERO_3.0_PRO.md §5, Reports' "Unexplained" line). Only the
 * accounts with such a checkpoint in the period are read. Investments'
 * value changes are not here: they are not flows, and never in Reports.
 */
export interface GapTotals {
  /** Value change total. */
  revaluations: number;
  /** Unexplained total. */
  adjustments: number;
  /** Gross Unexplained beside it (thesis S6). */
  grossAdjustments: number;
}

/** The Value change and Unexplained totals of the days `from` to `to`, with gross Unexplained. Major units. */
export const getGapTotals = async (userId: string, from: string, to: string): Promise<GapTotals> => {
  const after = shiftIsoDay(from, -1);
  const accounts = await accountsOf(userId);
  const parts = await Promise.all(
    accounts.map(async account => {
      const ordered = await checkpointsOf(userId, account);
      const touched = ordered.some(c => c.date > after && c.date <= to);
      return touched ? await movementIn(userId, account, ordered, after, to) : null;
    }),
  );
  const add = (pick: (m: AccountMovement) => number) =>
    fromMoneyUnits(parts.reduce((sum, m) => sum + (m ? pick(m) : 0), 0));
  return {
    revaluations: add(m => m.revaluations),
    adjustments: add(m => m.adjustments),
    grossAdjustments: add(m => m.grossAdjustments),
  };
};

export const articulate = async (userId: string, from: string, to: string): Promise<PeriodArticulation> => {
  const after = shiftIsoDay(from, -1);
  const [accounts, debts, summary, transfers] = await Promise.all([
    accountsOf(userId),
    debtsUpTo(userId, to),
    getDayRangeSummary(userId, after, to),
    rowsOf<AmountRow>('transfers', Q.where('user_id', userId), ...dayRangeClauses(after, to)),
  ]);
  const movements = await Promise.all(
    accounts.map(async account => ({
      type: toAccountType(account.type),
      movement: await movementIn(userId, account, await checkpointsOf(userId, account), after, to),
    })),
  );
  const debtLines = (asOf: string) => netDebtUnitsByPerson(debts, asOf);
  const startLines = linesOf(
    movements.map(({type, movement}) => ({type, balanceUnits: movement.start})),
    debtLines(after),
  );
  const endLines = linesOf(
    movements.map(({type, movement}) => ({type, balanceUnits: movement.end})),
    debtLines(to),
  );
  const sum = (pick: (m: (typeof movements)[number]['movement']) => number): number =>
    movements.reduce((total, {movement}) => total + pick(movement), 0);
  const result = articulationOf({
    netWorthChange: netWorthOf(endLines) - netWorthOf(startLines),
    received: toMoneyUnits(summary.received),
    spent: toMoneyUnits(summary.spent),
    revaluations: sum(m => m.revaluations),
    adjustments: sum(m => m.adjustments),
    grossAdjustments: sum(m => m.grossAdjustments),
  });
  // Moves: transfers, and every lend or borrow (a move between the person and an account, G2).
  const debtsInPeriod = debts.filter(row => row.date.slice(0, 10) > after);
  const moveRows = [...transfers, ...debtsInPeriod];
  return {
    netWorthChange: fromMoneyUnits(result.netWorthChange),
    received: fromMoneyUnits(result.received),
    spent: fromMoneyUnits(result.spent),
    kept: fromMoneyUnits(result.kept),
    revaluations: fromMoneyUnits(result.revaluations),
    adjustments: fromMoneyUnits(result.adjustments),
    grossAdjustments: fromMoneyUnits(result.grossAdjustments),
    moveCount: moveRows.length,
    moveTotal: fromMoneyUnits(moveRows.reduce((total, row) => total + toMoneyUnits(row.amount), 0)),
    holds: result.holds,
  };
};

/**
 * One account over the days after `after` (null: since the start) up to
 * `to` (thesis F7): both end balances and the five parts of the change.
 * `withoutCheck`: as if that check were not there (checkpointsOf).
 */
export const getAccountPeriod = async (
  userId: string,
  accountId: string,
  after: string | null,
  to: string,
  withoutCheck?: string,
): Promise<AccountPeriod> => {
  const [account] = await database
    .get<Account>('accounts')
    .query(Q.where('id', accountId), Q.where('user_id', userId))
    .fetch();
  if (!account) {
    throw new Error(`No account ${accountId} for this user`);
  }
  const ordered = await checkpointsOf(userId, account, withoutCheck);
  const opening = await openingOf(userId, account, ordered);
  const windowAfter = after === null ? null : (anchorOn(ordered, after)?.date ?? null);
  const inPeriod = ordered.filter(c => (after === null || c.date > after) && c.date <= to).map(c => c.date);
  const flows = await flowsAt(
    userId,
    account.id,
    windowAfter,
    after === null ? [to, ...inPeriod] : [after, to, ...inPeriod],
  );
  const range = [Q.where('user_id', userId), Q.where('account_id', accountId), ...dayRangeClauses(after, to)];
  const [expenses, refunds, incomes] = await Promise.all([
    rowsOf<AmountRow>('expenses', ...range),
    rowsOf<AmountRow>('refunds', ...range),
    rowsOf<AmountRow>('incomes', ...range),
  ]);
  const total = (rows: readonly AmountRow[]) => rows.reduce((t, row) => t + toMoneyUnits(row.amount), 0);
  const received = total(incomes);
  const spent = total(expenses) - total(refunds);
  if (after === null) {
    // Since the start: the Opening amount, then every row and every standing count's gap.
    const end = balanceOn(ordered, opening, flows, to);
    const movement = gapsOf(ordered, opening, flows, null, to);
    const allFlows = flows(null, to);
    return {
      start: 0,
      end: fromMoneyUnits(end),
      opening: fromMoneyUnits(opening.units),
      received: fromMoneyUnits(received),
      spent: fromMoneyUnits(spent),
      moves: fromMoneyUnits(allFlows - received + spent),
      revaluations: fromMoneyUnits(movement.revaluations),
      adjustments: fromMoneyUnits(movement.adjustments),
      grossAdjustments: fromMoneyUnits(movement.grossAdjustments),
    };
  }
  const movement = movementOf(ordered, opening, flows, after, to);
  return {
    start: fromMoneyUnits(movement.start),
    end: fromMoneyUnits(movement.end),
    opening: 0,
    received: fromMoneyUnits(received),
    spent: fromMoneyUnits(spent),
    moves: fromMoneyUnits(movement.flows - received + spent),
    revaluations: fromMoneyUnits(movement.revaluations),
    adjustments: fromMoneyUnits(movement.adjustments),
    grossAdjustments: fromMoneyUnits(movement.grossAdjustments),
  };
};

/** What a row on an account's month list is. */
type AccountEntryKind =
  | 'expense'
  | 'refund'
  | 'income'
  | 'transferIn'
  | 'transferOut'
  | 'lent'
  | 'borrowed'
  | 'checkpoint'
  /** On a person's list: money that came to them from one of your accounts (a lend). */
  | 'personIn'
  /** On a person's list: money that went from them to one of your accounts (a borrow, or paying you back). */
  | 'personOut';

/** One row of an account's month: every fact table merged (ZERO_3.0_PRO.md §5, AccountScreen). */
export interface AccountEntry {
  kind: AccountEntryKind;
  id: string;
  date: string;
  /** Its effect on the account, money in positive; for a checkpoint, the balance it set. Major units. */
  amount: number;
  /** The expense's title (a refund: its expense's), the note of money in, the other account, the person. */
  label: string;
  /** A refund's expense, for opening it. */
  expenseId?: string;
  /** The category of an expense, a refund (its expense's) or money in. */
  category?: EntryCategory;
  /** A transfer's or a debt row's note, '' when none. */
  note?: string;
  /** A transfer's two accounts as stored, from and to: what the undo strip names it by (owner ruling C12). */
  moveEnds?: {from: string; to: string};
}

/** A category as an entry row shows it. */
interface EntryCategory {
  name: string;
  icon: string;
  color: string;
}

interface RawIdRow extends AmountRow {
  id: string;
  created_at: number;
}

/**
 * Every row on one account dated after `after` (null: since the start) up to
 * `to`, newest first: the account screen's list, and a priced account's since
 * the start (board a-priced).
 */
export const getAccountEntries = (
  userId: string,
  accountId: string,
  after: string | null,
  to: string,
): Promise<AccountEntry[]> => entriesIn(userId, accountId, dayRangeClauses(after, to), after, to);

/**
 * An account's rows newest first (F112), in the order ruling A1 reads them:
 * days newest first; within a day by when each was made, so a check sits
 * above the rows it holds and below the rows of its day made after it. A
 * check not made on its own day is the end of the day (top); a row not made
 * on its own day is inside any check of it (bottom). Then by the row's own
 * time, then when it was made.
 */
const newestFirst = (madeAt: ReadonlyMap<string, number>) => {
  const keyOf = (entry: AccountEntry): number => {
    const day = entry.date.slice(0, 10);
    const at = madeAt.get(entry.id) ?? Number.NaN;
    const onItsDay =
      at >= startOfLocalDay(day) && at < startOfLocalDay(shiftIsoDay(day, 1)) && !isLegacyStamp(entry.date, at);
    if (entry.kind === 'checkpoint') {
      return onItsDay ? at : Number.POSITIVE_INFINITY;
    }
    return onItsDay ? at : Number.NEGATIVE_INFINITY;
  };
  return (a: AccountEntry, b: AccountEntry): number => {
    const byDay = compareDateKeys(a.date.slice(0, 10), b.date.slice(0, 10), -1);
    if (byDay !== 0) {
      return byDay;
    }
    const ka = keyOf(a);
    const kb = keyOf(b);
    if (ka !== kb) {
      return ka > kb ? -1 : 1;
    }
    // Made at the same moment, a row is inside the check: the check is listed above it.
    if ((a.kind === 'checkpoint') !== (b.kind === 'checkpoint')) {
      return a.kind === 'checkpoint' ? -1 : 1;
    }
    return compareDateKeys(a.date, b.date, -1) || (madeAt.get(b.id) ?? 0) - (madeAt.get(a.id) ?? 0);
  };
};

const entriesIn = async (
  userId: string,
  accountId: string,
  month: Clause[],
  after: string | null,
  to: string,
): Promise<AccountEntry[]> => {
  const own = [Q.where('user_id', userId), Q.where('account_id', accountId), ...month];
  const [self] = await database
    .get<Account>('accounts')
    .query(Q.where('id', accountId), Q.where('user_id', userId))
    .fetch();
  // A debt row that names no account is a move through the default account (G2).
  const debtClauses = self?.isDefault
    ? [
        Q.where('user_id', userId),
        Q.or(Q.where('account_id', accountId), Q.where('account_id', null), Q.where('account_id', '')),
        ...month,
      ]
    : own;
  const [expenses, refunds, incomes, sent, received, debts, checkpoints, accounts] = await Promise.all([
    rowsOf<RawIdRow & {title: string; category_id: string}>('expenses', ...own),
    rowsOf<RawIdRow & {expense_id: string}>('refunds', ...own),
    rowsOf<RawIdRow & {note: string | null; category_id: string}>('incomes', ...own),
    rowsOf<RawIdRow & {to_account_id: string; note: string | null}>(
      'transfers',
      Q.where('user_id', userId),
      Q.where('from_account_id', accountId),
      ...month,
    ),
    rowsOf<RawIdRow & {from_account_id: string; note: string | null}>(
      'transfers',
      Q.where('user_id', userId),
      Q.where('to_account_id', accountId),
      ...month,
    ),
    rowsOf<RawIdRow & RawDebtRow & {description: string | null}>('debts', ...debtClauses),
    rowsOf<RawCheckpointRow>('checkpoints', ...own),
    accountsOf(userId),
  ]);
  const accountName = new Map(accounts.map(a => [a.id, a.name]));
  const parentIds = [...new Set(refunds.map(r => r.expense_id))];
  const debtorIds = [...new Set(debts.map(d => d.debtor_id))];
  const [parents, debtors] = await Promise.all([
    parentIds.length === 0
      ? Promise.resolve([])
      : rowsOf<{id: string; title: string; category_id: string}>('expenses', Q.where('id', Q.oneOf(parentIds))),
    debtorIds.length === 0
      ? Promise.resolve([])
      : rowsOf<{id: string; title: string}>('debtors', Q.where('id', Q.oneOf(debtorIds))),
  ]);
  const parentTitle = new Map(parents.map(p => [p.id, p.title]));
  const parentCategory = new Map(parents.map(p => [p.id, p.category_id]));
  const debtorTitle = new Map(debtors.map(d => [d.id, d.title]));
  const categoryIds = [
    ...new Set([...expenses.map(r => r.category_id), ...incomes.map(r => r.category_id), ...parentCategory.values()]),
  ];
  const categories =
    categoryIds.length === 0
      ? []
      : await rowsOf<{id: string; name: string; icon: string | null; color: string}>(
          'categories',
          Q.where('id', Q.oneOf(categoryIds)),
        );
  const categoryOf = new Map(categories.map(c => [c.id, {name: c.name, icon: c.icon ?? '', color: c.color}] as const));
  const entries: AccountEntry[] = [
    ...expenses.map(r => ({
      kind: 'expense' as const,
      id: r.id,
      date: r.date,
      amount: -r.amount,
      label: r.title,
      category: categoryOf.get(r.category_id),
    })),
    ...refunds.map(r => ({
      kind: 'refund' as const,
      id: r.id,
      date: r.date,
      amount: r.amount,
      label: parentTitle.get(r.expense_id) ?? '',
      expenseId: r.expense_id,
      category: categoryOf.get(parentCategory.get(r.expense_id) ?? ''),
    })),
    ...incomes.map(r => ({
      kind: 'income' as const,
      id: r.id,
      date: r.date,
      amount: r.amount,
      label: r.note ?? '',
      category: categoryOf.get(r.category_id),
    })),
    ...sent.map(r => ({
      kind: 'transferOut' as const,
      id: r.id,
      date: r.date,
      amount: -r.amount,
      label: accountName.get(r.to_account_id) ?? '',
      note: r.note ?? '',
      moveEnds: {from: self?.name ?? '', to: accountName.get(r.to_account_id) ?? ''},
    })),
    ...received.map(r => ({
      kind: 'transferIn' as const,
      id: r.id,
      date: r.date,
      amount: r.amount,
      label: accountName.get(r.from_account_id) ?? '',
      note: r.note ?? '',
      moveEnds: {from: accountName.get(r.from_account_id) ?? '', to: self?.name ?? ''},
    })),
    ...debts.map(r =>
      isBorrowType(r.type)
        ? {
            kind: 'borrowed' as const,
            id: r.id,
            date: r.date,
            amount: r.amount,
            label: debtorTitle.get(r.debtor_id) ?? '',
            note: r.description ?? '',
          }
        : {
            kind: 'lent' as const,
            id: r.id,
            date: r.date,
            amount: -r.amount,
            label: debtorTitle.get(r.debtor_id) ?? '',
            note: r.description ?? '',
          },
    ),
    ...checkpoints.map(r => ({kind: 'checkpoint' as const, id: r.id, date: r.date, amount: r.balance, label: ''})),
    // The form's starting count, when a Check balance dated before it gave it a gap (listedCountsOf).
    ...(self ? listedCountsOf(await checkpointsOf(userId, self)).listed : [])
      .filter(c => isFormStartingCount(c.id) && (after === null || c.date > after) && c.date <= to)
      .map(c => ({
        kind: 'checkpoint' as const,
        id: c.id,
        date: c.date,
        amount: fromMoneyUnits(c.balanceUnits),
        label: '',
      })),
  ];
  const madeAt = new Map<string, number>(
    [...expenses, ...refunds, ...incomes, ...sent, ...received, ...debts, ...checkpoints].map(r => [
      r.id,
      r.created_at,
    ]),
  );
  if (self) {
    // The form's starting count was made with the account (ruling A1, as checkpointsOf reads it).
    madeAt.set(startingCountId(self.id), self.createdAt.getTime());
  }
  return entries.sort(newestFirst(madeAt));
};

/** One standing count of an account and its gap as the rows stand now (thesis Rule 3). Major units. */
export interface AccountCount {
  id: string;
  date: string;
  balance: number;
  /** Value change on a priced account, Unexplained on any other. */
  gap: number;
  kind: CheckpointKind;
}

const accountOf = async (userId: string, accountId: string): Promise<Account> => {
  const [account] = await database
    .get<Account>('accounts')
    .query(Q.where('id', accountId), Q.where('user_id', userId))
    .fetch();
  if (!account) {
    throw new Error(`No account ${accountId} for this user`);
  }
  return account;
};

/**
 * Every standing count of one account, oldest first, each with the gap it
 * finds today (a count set aside by a later one on its day has none and is
 * left out). The account screen's "it matched" and its count rows read this.
 * `withoutCheck`: as if that check were not there (checkpointsOf).
 */
export const getAccountCounts = async (
  userId: string,
  accountId: string,
  withoutCheck?: string,
): Promise<AccountCount[]> => {
  const account = await accountOf(userId, accountId);
  const {standing, listed} = listedCountsOf(await checkpointsOf(userId, account, withoutCheck));
  if (listed.length === 0) {
    return [];
  }
  const opening = await openingOf(userId, account, standing);
  const flows = await flowsAt(
    userId,
    accountId,
    null,
    standing.map(c => c.date),
  );
  return standing.flatMap((c, index) =>
    listed.includes(c)
      ? [
          {
            id: c.id,
            date: c.date,
            balance: fromMoneyUnits(c.balanceUnits),
            gap: fromMoneyUnits(effectiveGap(standing, index, opening, flows)),
            kind: c.kind,
          },
        ]
      : [],
  );
};

const ENTRY_TABLES = ['expenses', 'refunds', 'incomes'] as const;

/**
 * Whether the account has any row or check dated on or before `upTo` (F129):
 * counts only, so the account screen offers "Earlier entries" just when there
 * is something earlier, without reading the history. The same rows the list
 * would show (entriesIn): a debt naming no account is the default account's.
 */
export const hasEntriesUpTo = async (userId: string, accountId: string, upTo: string): Promise<boolean> => {
  const range = dayRangeClauses(null, upTo);
  const [self] = await database
    .get<Account>('accounts')
    .query(Q.where('id', accountId), Q.where('user_id', userId))
    .fetch();
  const debtAccount = self?.isDefault
    ? Q.or(Q.where('account_id', accountId), Q.where('account_id', null), Q.where('account_id', ''))
    : Q.where('account_id', accountId);
  const counts = await Promise.all([
    ...[...ENTRY_TABLES, 'checkpoints' as const].map(table =>
      database
        .get(table)
        .query(Q.where('user_id', userId), Q.where('account_id', accountId), ...range)
        .fetchCount(),
    ),
    database
      .get('transfers')
      .query(
        Q.where('user_id', userId),
        Q.or(Q.where('from_account_id', accountId), Q.where('to_account_id', accountId)),
        ...range,
      )
      .fetchCount(),
    database
      .get('debts')
      .query(Q.where('user_id', userId), debtAccount, ...range)
      .fetchCount(),
  ]);
  return counts.some(count => count > 0);
};

/** The account's rows of every kind in a day range, as queries (hasEntriesBetween). */
const entryQueriesOf = (userId: string, accountId: string, range: Clause[]) => [
  ...ENTRY_TABLES.map(table =>
    database.get(table).query(Q.where('user_id', userId), Q.where('account_id', accountId), ...range),
  ),
  database
    .get('transfers')
    .query(
      Q.where('user_id', userId),
      Q.or(Q.where('from_account_id', accountId), Q.where('to_account_id', accountId)),
      ...range,
    ),
  database.get('debts').query(Q.where('user_id', userId), Q.where('account_id', accountId), ...range),
];

/**
 * B156 (ruling A1): whether a row dated on `day` counts after the account's
 * standing count of that day (made that day, with the row made after it).
 * Such a row moves the balance, so it is an entry since the count.
 */
const hasEntriesAfterCheckOn = async (userId: string, accountId: string, day: string): Promise<boolean> => {
  const [account] = await database
    .get<Account>('accounts')
    .query(Q.where('id', accountId), Q.where('user_id', userId))
    .fetch();
  if (!account) {
    return false;
  }
  const check = standingOf(await checkpointsOf(userId, account)).find(c => c.date === day);
  if (!check || madeAfterWindow(check) === null) {
    return false;
  }
  const rows = await Promise.all(
    entryQueriesOf(userId, accountId, dayRangeClauses(shiftIsoDay(day, -1), day)).map(
      // unsafeFetchRaw is typed any[]; every one of these tables has `date` and `created_at` (schema.ts).
      query => query.unsafeFetchRaw() as Promise<Array<{date: string; created_at: number}>>,
    ),
  );
  return rows.flat().some(row => countsAfterCheck(check, {date: row.date, createdAt: row.created_at}));
};

/**
 * Whether any entry on the account follows its count of day `after`, up to
 * `upTo` (thesis S7: a priced balance says when entries follow its last
 * count): one dated after that day, or dated on it and counting after the
 * count (ruling A1, B156). Counts only; reads no amount.
 */
export const hasEntriesBetween = async (
  userId: string,
  accountId: string,
  after: string,
  upTo: string,
): Promise<boolean> => {
  if (after > upTo) {
    return false;
  }
  if (after < upTo) {
    const counts = await Promise.all(
      entryQueriesOf(userId, accountId, dayRangeClauses(after, upTo)).map(query => query.fetchCount()),
    );
    if (counts.some(count => count > 0)) {
      return true;
    }
  }
  return hasEntriesAfterCheckOn(userId, accountId, after);
};

/** A person (a `debtors` row) as an account: their balance at the end of a day. Above zero they owe you. */
export interface PersonBalance {
  debtorId: string;
  name: string;
  /** The heading they are listed under: `debtors.type` as stored. */
  heading: string;
  balance: number;
  icon: string;
  color: string;
  /** False for a person switched off (`debtor_status`): no screen does it, an old backup can (B166). */
  active: boolean;
}

interface RawDebtorRow {
  id: string;
  title: string;
  type: string;
  icon: string | null;
  color: string;
  /** A boolean column: SQLite hands back 0 or 1, LokiJS (jest) a boolean. */
  debtor_status: boolean | number;
}

const debtUnits = (row: RawDebtRow) => ({
  units: toMoneyUnits(row.amount),
  borrow: isBorrowType(row.type),
  day: row.date.slice(0, 10),
});

/** Every person of the user with their balance at the end of `asOf` (design §2.1 PersonBalance). */
export const getPersonBalances = async (userId: string, asOf: string): Promise<PersonBalance[]> => {
  const [debtors, debts] = await Promise.all([
    rowsOf<RawDebtorRow>('debtors', Q.where('user_id', userId)),
    debtsUpTo(userId, asOf),
  ]);
  const rowsBy = new Map<string, Array<ReturnType<typeof debtUnits>>>();
  for (const row of debts) {
    const list = rowsBy.get(row.debtor_id) ?? [];
    list.push(debtUnits(row));
    rowsBy.set(row.debtor_id, list);
  }
  return debtors.map(d => ({
    debtorId: d.id,
    name: d.title,
    heading: d.type,
    balance: fromMoneyUnits(personBalanceUnits(rowsBy.get(d.id) ?? [])),
    icon: d.icon ?? '',
    color: d.color,
    active: Boolean(d.debtor_status),
  }));
};

const personRows = (userId: string, debtorId: string, to: string) =>
  rowsOf<RawDebtRow & {id: string; description: string | null}>(
    'debts',
    Q.where('user_id', userId),
    Q.where('debtor_id', debtorId),
    ...dayRangeClauses(null, to),
  );

/**
 * A person over the days after `after` up to `to` (thesis F7): both end
 * balances and the moves between them, in the shape of an account's period.
 * A person has no Money in, Spent or gap: every row with them is a move.
 */
export const getPersonPeriod = async (
  userId: string,
  debtorId: string,
  after: string,
  to: string,
): Promise<AccountPeriod> => {
  const period = personPeriodOf((await personRows(userId, debtorId, to)).map(debtUnits), after, to);
  return {
    start: fromMoneyUnits(period.start),
    end: fromMoneyUnits(period.end),
    opening: 0,
    received: 0,
    spent: 0,
    moves: fromMoneyUnits(period.moves),
    revaluations: 0,
    adjustments: 0,
    grossAdjustments: 0,
  };
};

/**
 * Every row with a person dated after `after` up to `to`, newest first, each
 * named by the account the money went through. A row that names no account
 * went through the default account (§19 G2 reading (a)).
 */
export const getPersonEntries = async (
  userId: string,
  debtorId: string,
  after: string,
  to: string,
): Promise<AccountEntry[]> => {
  const [rows, accounts] = await Promise.all([personRows(userId, debtorId, to), accountsOf(userId)]);
  const name = new Map(accounts.map(a => [a.id, a.name]));
  const fallback = accounts.find(a => a.isDefault)?.name ?? '';
  return rows
    .filter(row => row.date.slice(0, 10) > after)
    .map(row => {
      const borrow = isBorrowType(row.type);
      return {
        kind: borrow ? ('personOut' as const) : ('personIn' as const),
        id: row.id,
        date: row.date,
        amount: borrow ? -row.amount : row.amount,
        label: (row.account_id && name.get(row.account_id)) || fallback,
        note: row.description ?? '',
      };
    })
    .sort((a, b) => compareDateKeys(a.date, b.date, -1));
};
