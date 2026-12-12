import type {AccountEntry} from '../data/services/netWorthService';
import {fromMoneyUnits, toMoneyUnits} from '../domain/money';
import type {AccountView, ShownEntry} from './hooks/usePersonDetail';

/** A row waiting on the undo strip, or a refund of an expense that is (owner ruling A6). */
const isPendingEntry = (entry: AccountEntry, hidden: ReadonlySet<string>): boolean =>
  entry.kind !== 'checkpoint' &&
  (hidden.has(entry.id) || (entry.expenseId !== undefined && hidden.has(entry.expenseId)));

const add = (a: number, b: number): number => fromMoneyUnits(toMoneyUnits(a) + toMoneyUnits(b));

/**
 * An account or a person as it reads once the rows waiting on the undo strip
 * are written away (owner ruling A6): the rows leave the list, and the
 * balance, the period's lines and the day figures drop with them at once.
 *
 * Ruling A1: the list is in the order the balance is read, newest first, so
 * the nearest standing check listed above a row holds it. Deleting a held row
 * leaves the balance where the check set it and moves the check's gap
 * (Unexplained, or Value change when priced) by the row's effect instead.
 * A row no check holds takes its effect off the balance, and off the start of
 * the period when it is dated before it.
 *
 * The same view comes back while nothing on it is pending, so a screen can memo on it.
 */
export const withoutPending = <V extends AccountView>(view: V, hidden: ReadonlySet<string>): V => {
  const older = view.older ?? [];
  if (hidden.size === 0 || ![...view.entries, ...older].some(row => isPendingEntry(row.entry, hidden))) {
    return view;
  }
  const period = {...view.period};
  let balance = view.balance;
  /** What each holding check's gap moves by. */
  const gapMoves = new Map<string, number>();
  const gapLine = view.priced ? 'revaluations' : 'adjustments';
  let holder: {id: string; inPeriod: boolean} | null = null;
  const walk = (rows: readonly ShownEntry[], inPeriod: boolean) => {
    for (const {entry, effect, count} of rows) {
      if (entry.kind === 'checkpoint') {
        // Each older standing check takes over the rows below it; a count set
        // aside by a later one on its day holds nothing (it has no standing count).
        if (count !== undefined) {
          holder = {id: entry.id, inPeriod};
        }
        continue;
      }
      if (!isPendingEntry(entry, hidden)) {
        continue;
      }
      if (inPeriod) {
        // The line the row was counted on loses it.
        if (entry.kind === 'income') {
          period.received = add(period.received, -effect);
        } else if (entry.kind === 'expense' || entry.kind === 'refund') {
          period.spent = add(period.spent, effect);
        } else {
          period.moves = add(period.moves, -effect);
        }
      }
      const by: {id: string; inPeriod: boolean} | null = holder;
      if (by === null) {
        balance = add(balance, -effect);
        period.end = add(period.end, -effect);
        if (!inPeriod) {
          period.start = add(period.start, -effect);
        }
        continue;
      }
      gapMoves.set(by.id, add(gapMoves.get(by.id) ?? 0, effect));
      if (by.inPeriod) {
        period[gapLine] = add(period[gapLine], effect);
        if (!inPeriod) {
          period.start = add(period.start, -effect);
        }
      }
    }
  };
  // Newest first: holders are met before the rows they hold.
  walk(view.entries, true);
  walk(older, false);

  const restate = (rows: readonly ShownEntry[]): ShownEntry[] =>
    rows
      .filter(row => !isPendingEntry(row.entry, hidden))
      .map(row => {
        const moved = gapMoves.get(row.entry.id);
        if (moved === undefined || row.count === undefined) {
          return row;
        }
        const gap = add(row.count.gap, moved);
        if (!view.priced && view.entries.includes(row)) {
          // Gross Unexplained is the sum of the gaps' sizes in the period.
          period.grossAdjustments = add(period.grossAdjustments, Math.abs(gap) - Math.abs(row.count.gap));
        }
        return {...row, effect: gap, count: {...row.count, gap}};
      });
  const entries = restate(view.entries);
  const restatedOlder = view.older === null ? null : restate(view.older);
  const lastMoved = view.lastCount ? gapMoves.get(view.lastCount.id) : undefined;
  const lastCount =
    view.lastCount && lastMoved !== undefined
      ? {...view.lastCount, gap: add(view.lastCount.gap, lastMoved)}
      : view.lastCount;
  return {...view, balance, period, entries, older: restatedOlder, lastCount};
};

/**
 * A list's spending rows as they read once the deletes waiting on the undo
 * strip are written away (owner ruling A6, I-400): a waiting expense, a waiting
 * refund, and every refund of a waiting expense leave its figure at once, as
 * they leave the list. The same rows come back while nothing waits, so a
 * screen can memo on them.
 */
export const shownSpending = <E extends {id: string}, R extends {id: string; expenseId: string}>(
  expenses: readonly E[],
  refunds: readonly R[],
  hidden: ReadonlySet<string>,
): {expenses: readonly E[]; refunds: readonly R[]} =>
  hidden.size === 0
    ? {expenses, refunds}
    : {
        expenses: expenses.filter(e => !hidden.has(e.id)),
        refunds: refunds.filter(r => !hidden.has(r.id) && !hidden.has(r.expenseId)),
      };

/**
 * What came back on an expense once the refunds waiting on the undo strip are written away (owner
 * ruling A6, HOME-026): its row's "₹50 refunded" drops with the figures at once.
 */
export const refundedShown = (
  expenseId: string,
  refunded: number,
  refunds: ReadonlyArray<{id: string; expenseId: string; amount: number}>,
  hidden: ReadonlySet<string>,
): number =>
  hidden.size === 0
    ? refunded
    : refunds
        .filter(refund => refund.expenseId === expenseId && hidden.has(refund.id))
        .reduce((left, refund) => add(left, -refund.amount), refunded);
