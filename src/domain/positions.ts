import type {CheckpointKind} from './types';
import {positionLineOf, type AccountType} from './accounts';

/**
 * Positions (ZERO_SYSTEM_DESIGN.md §2.1, R8, R15, R16): what an account
 * holds on a day, net worth, and the articulation that ties net worth to the
 * period's flows. Pure, in money units (domain/money: exact integers), on
 * numbers the caller has already read. netWorthService reads the rows; this
 * decides what they add up to, so the service and the tests' brute force
 * cannot disagree about a rule.
 *
 * Days are 'YYYY-MM-DD' and compare as strings. A day range `(after, upTo]`
 * is every row dated after `after` and on or before `upTo`; `after: null`
 * means from the beginning.
 *
 * The balance rule (ZERO_THESIS.md Rule 3), one sentence each:
 * - A checkpoint is a count: the balance at the END of its day, as the user read it.
 * - The anchor is the last checkpoint on or before the day asked for
 *   (same day: the one made last stands). Without one, the Opening amount.
 * - The Opening amount is dated at the start: in every balance on every day,
 *   in no period, and never a cause of change (thesis Result 4).
 * - Every row of the account counts on its own day after the anchor.
 */

/** An account's Opening amount, dated at the start (worked out by `openingAtStart` when the starting count has a day). */
export interface Opening {
  units: number;
}

/**
 * The Opening amount from a starting count (thesis Rule 3): the counted
 * balance less what the account's entries had already done by the end of
 * the count's day. With no day the count is at the start and is the amount.
 */
export const openingAtStart = (countUnits: number, entriesUpToCountDay: number): number =>
  countUnits - entriesUpToCountDay;

/** A checkpoint as the position rules need it. */
export interface CheckpointPoint {
  id: string;
  date: string;
  balanceUnits: number;
  /** Epoch ms; orders two checkpoints of one day (the later one is the anchor). */
  createdAt: number;
  kind: CheckpointKind;
}

/** The id of an account's starting count among its counts (as of a day); no checkpoint row has it. */
export const startingCountId = (accountId: string): string => `start:${accountId}`;

/**
 * True for the count that is the account form's "has a balance already … as
 * of" (no checkpoint row: it is changed in the account form, not deleted).
 * The account screen lists it only when a Check balance dated before it made
 * it an ordinary count with a gap of its own (thesis "Starting count").
 */
export const isFormStartingCount = (countId: string): boolean => countId.startsWith('start:');

/** Net money into one account over `(after, upTo]`, in units: money in positive, money out negative. */
export type FlowsBetween = (after: string | null, upTo: string) => number;

/** Oldest first: by day, then by when it was made, then by id (so the order is total). */
export const compareCheckpoints = (a: CheckpointPoint, b: CheckpointPoint): number => {
  if (a.date !== b.date) {
    return a.date < b.date ? -1 : 1;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt - b.createdAt;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

/** The anchor for `asOf` among checkpoints already in `compareCheckpoints` order. */
export const anchorOn = (ordered: readonly CheckpointPoint[], asOf: string): CheckpointPoint | undefined => {
  let anchor: CheckpointPoint | undefined;
  for (const checkpoint of ordered) {
    if (checkpoint.date > asOf) {
      break;
    }
    anchor = checkpoint;
  }
  return anchor;
};

/**
 * The Opening amount if a range `(after, …]` holds it: only a range from the
 * start does, because the amount is dated at the start. An anchor has
 * already taken it in.
 * @internal Used by the functions below; tests check it alone.
 */
export const openingBetween = (opening: Opening, after: string | null): number => (after === null ? opening.units : 0);

/**
 * The checkpoints that stand (thesis "Count"): of two or more on one day,
 * only the one made last. Input and output in `compareCheckpoints` order.
 */
export const standingOf = (ordered: readonly CheckpointPoint[]): CheckpointPoint[] =>
  ordered.filter((checkpoint, i) => ordered[i + 1]?.date !== checkpoint.date);

/** An account's balance at the end of `asOf` (the anchor plus everything after it). */
export const balanceOn = (
  ordered: readonly CheckpointPoint[],
  opening: Opening,
  flows: FlowsBetween,
  asOf: string,
): number => {
  const anchor = anchorOn(ordered, asOf);
  const after = anchor?.date ?? null;
  return (anchor?.balanceUnits ?? 0) + openingBetween(opening, after) + flows(after, asOf);
};

/**
 * What a checkpoint changed, as things stand now: its balance minus the
 * balance the rows gave on its day without it. Equal to the gap stored when
 * it was accepted until an entry is added, edited or removed on or before
 * that day; from then on this one is the true gap, so the articulation stays
 * exact while the stored gap stays the record of what the user was shown.
 * Used by movementOf and by the account screen's counts (getAccountCounts).
 */
export const effectiveGap = (
  ordered: readonly CheckpointPoint[],
  index: number,
  opening: Opening,
  flows: FlowsBetween,
): number => {
  const checkpoint = ordered[index];
  if (!checkpoint) {
    return 0;
  }
  const previous = index > 0 ? ordered[index - 1] : undefined;
  const after = previous?.date ?? null;
  const without = (previous?.balanceUnits ?? 0) + openingBetween(opening, after) + flows(after, checkpoint.date);
  return checkpoint.balanceUnits - without;
};

/** One account's movement over `(after, upTo]`, split by cause. `end − start = flows + revaluations + adjustments`. */
export interface AccountMovement {
  start: number;
  end: number;
  /** Rows: entries, transfers and debts through the account. */
  flows: number;
  /** Value change total: gaps of standing counts in the period on a priced account. */
  revaluations: number;
  /** Unexplained total: gaps of standing counts in the period on an account that is not priced. */
  adjustments: number;
  /** Gross Unexplained (thesis S6): the same gaps added without regard to direction. */
  grossAdjustments: number;
}

/** The gaps of the standing counts dated in `(after, upTo]` (`after` null: since the start), split by kind. */
export const gapsOf = (
  ordered: readonly CheckpointPoint[],
  opening: Opening,
  flows: FlowsBetween,
  after: string | null,
  upTo: string,
): Pick<AccountMovement, 'revaluations' | 'adjustments' | 'grossAdjustments'> => {
  let revaluations = 0;
  let adjustments = 0;
  let grossAdjustments = 0;
  // Only counts that stand have a gap of their own; one set aside on its day has none (thesis Rule 3).
  const standing = standingOf(ordered);
  standing.forEach((checkpoint, index) => {
    if ((after === null || checkpoint.date > after) && checkpoint.date <= upTo) {
      const gap = effectiveGap(standing, index, opening, flows);
      if (checkpoint.kind === 'revaluation') {
        revaluations += gap;
      } else {
        adjustments += gap;
        grossAdjustments += Math.abs(gap);
      }
    }
  });
  return {revaluations, adjustments, grossAdjustments};
};

export const movementOf = (
  ordered: readonly CheckpointPoint[],
  opening: Opening,
  flows: FlowsBetween,
  after: string,
  upTo: string,
): AccountMovement => ({
  start: balanceOn(ordered, opening, flows, after),
  end: balanceOn(ordered, opening, flows, upTo),
  flows: flows(after, upTo),
  ...gapsOf(ordered, opening, flows, after, upTo),
});

/** Net worth's four lines (design §2.1), each a non-negative reading except where an account itself is below zero. */
export interface NetWorthLines {
  cashAndBank: number;
  investments: number;
  /** What people owe you (lendings not yet paid back, by person). */
  owedToYou: number;
  /** What you owe: borrowings not yet paid back, and cards below zero. Positive. */
  youOwe: number;
}

/** Net worth from its lines: what you hold and are owed, less what you owe. */
export const netWorthOf = (lines: NetWorthLines): number =>
  lines.cashAndBank + lines.investments + lines.owedToYou - lines.youOwe;

/**
 * The four lines from each account's balance and each person's net debt
 * (units; positive = you owe them, as domain/debtType's netDebt).
 */
export const linesOf = (
  accounts: ReadonlyArray<{type: AccountType; balanceUnits: number}>,
  netDebtByPerson: Iterable<number>,
): NetWorthLines => {
  const lines: NetWorthLines = {cashAndBank: 0, investments: 0, owedToYou: 0, youOwe: 0};
  for (const {type, balanceUnits} of accounts) {
    const line = positionLineOf(type, balanceUnits);
    lines[line] += line === 'youOwe' ? -balanceUnits : balanceUnits;
  }
  for (const net of netDebtByPerson) {
    if (net > 0) {
      lines.youOwe += net;
    } else {
      lines.owedToYou -= net;
    }
  }
  return lines;
};

/**
 * The above-zero part and the below-zero part of a set of balances (thesis
 * section 4), each as it stands with no sign turned. They add up to the sum.
 */
export interface Parts {
  above: number;
  below: number;
}

export const partsOf = (balances: Iterable<number>): Parts => {
  const parts: Parts = {above: 0, below: 0};
  for (const units of balances) {
    if (units > 0) {
      parts.above += units;
    } else {
      parts.below += units;
    }
  }
  return parts;
};

/**
 * Why net worth changed over a period (thesis Result 4, R16): the change on
 * one side; In − Out + Value change + Unexplained on the other. There is no
 * Opening term and no other term. `holds` is exact equality in units;
 * anything else means a row sits outside every account (an orphaned
 * reference) and Diagnostics says so.
 */
export interface Articulation {
  netWorthChange: number;
  /** In total (Money in). */
  received: number;
  /** Out total (Spent: expenses less refunds). */
  spent: number;
  kept: number;
  revaluations: number;
  adjustments: number;
  grossAdjustments: number;
  explained: number;
  holds: boolean;
}

export const articulationOf = (parts: {
  netWorthChange: number;
  received: number;
  spent: number;
  revaluations: number;
  adjustments: number;
  grossAdjustments: number;
}): Articulation => {
  const kept = parts.received - parts.spent;
  const explained = kept + parts.revaluations + parts.adjustments;
  return {...parts, kept, explained, holds: explained === parts.netWorthChange};
};
