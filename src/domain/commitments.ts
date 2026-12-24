import {fromMoneyUnits, toMoneyUnits} from './money';
import {classOf, type AccountType} from './accounts';
import type {RuleTarget} from './recurrence';

/**
 * What is already spoken for (3.0 UX revamp, v2): the recurring entries still
 * to come in a stretch of days, what they add up to, and what that leaves of
 * the money the user can spend. Pure subtraction of things the user entered:
 * nothing is predicted. A bill whose amount varies is named, never guessed.
 */

/** One occurrence still to come, as commitmentsService reads it. */
export interface Due {
  ruleId: string;
  index: number;
  day: string;
  title: string;
  target: RuleTarget;
  /** Null: the amount varies, so it is named and not summed. */
  amount: number | null;
  /**
   * Money that leaves what the user has in hand: an expense paid from money
   * to spend, or a transfer out of it into a card, a loan or savings (a card
   * bill, an EMI, an SIP). Money in, an expense charged to a card (in hand
   * changes only when the bill is paid) and a move between two spend
   * accounts do not.
   */
  leaves: boolean;
  /**
   * A transfer into a card: a card bill. It leaves money in hand (owner ruling
   * D-L), and Coming up says how much of Still to pay it is. Absent: not one.
   */
  paysCard?: boolean;
}

export interface StillToPay {
  /** The fixed amounts that leave, summed exactly. */
  total: number;
  /** Every occurrence that leaves, soonest first (fixed and varying). */
  items: Due[];
  /** The title of each rule whose amount varies, once per rule (two rules may share a name), in date order. */
  varies: string[];
}

/**
 * The occurrences that take money out of what the user can spend, and their sum.
 *
 * @internal Used by `commitmentParts`; tests pin it on its own.
 */
export const stillToPay = (upcoming: readonly Due[]): StillToPay => {
  const items = upcoming.filter(due => due.leaves);
  const units = items.reduce((sum, due) => sum + (due.amount === null ? 0 : toMoneyUnits(due.amount)), 0);
  // B172: by rule, not by name: two rules both called "Sub" are two that vary.
  const counted = new Set<string>();
  const varies: string[] = [];
  for (const due of items) {
    if (due.amount === null && !counted.has(due.ruleId)) {
      counted.add(due.ruleId);
      varies.push(due.title);
    }
  }
  return {total: fromMoneyUnits(units), items, varies};
};

/**
 * The recurring expenses still to come, summed: the part of a budget that is
 * not free. Transfers are not spending and never count against a budget (R2).
 */
export const billsInBudget = (upcoming: readonly Due[]): number =>
  fromMoneyUnits(
    upcoming.reduce(
      (sum, due) => sum + (due.target === 'expense' && due.amount !== null ? toMoneyUnits(due.amount) : 0),
      0,
    ),
  );

/** The fixed amounts of the occurrences that pass `keep`, summed exactly. */
const sumOf = (upcoming: readonly Due[], keep: (due: Due) => boolean): number =>
  fromMoneyUnits(
    upcoming.reduce((sum, due) => sum + (keep(due) && due.amount !== null ? toMoneyUnits(due.amount) : 0), 0),
  );

/** What is still to come, in every set a screen names (H3, NEW-9): no screen sums these by hand. */
export interface CommitmentParts {
  /** The recurring expenses (billsInBudget): Home's meter and "Spending bills". */
  bills: number;
  /** What leaves money in hand (stillToPay): Coming up's hero. */
  still: StillToPay;
  /** The expenses charged to a card: bills, but not in `still` until the card bill is paid. */
  charged: number;
  /** The card bills inside `still` (D-L): "includes card bills ₹X". */
  cardBills: number;
}

/** Every set at once, from one read of what is due. */
export const commitmentParts = (upcoming: readonly Due[]): CommitmentParts => ({
  bills: billsInBudget(upcoming),
  still: stillToPay(upcoming),
  charged: sumOf(upcoming, due => due.target === 'expense' && !due.leaves),
  cardBills: sumOf(upcoming, due => due.leaves && due.paysCard === true),
});

/** An account type whose balance is money in hand: spend accounts only. Cards, loans and savings are not. */
export const isSpendable = (type: AccountType): boolean => classOf(type) === 'spend';

/** `amount` less `less`, exact. @internal Exported so a test pins the exact sum. */
export const lessOf = (amount: number, less: number): number =>
  fromMoneyUnits(toMoneyUnits(amount) - toMoneyUnits(less));

/** Occurrences of one rule on later days folded into its first: "Milk, 3 more times". */
export interface FoldedDue extends Due {
  /** How many later occurrences of the same rule were folded in. */
  more: number;
  /** The fixed amounts of all of them together; null when it varies. */
  sum: number | null;
}

/** One line per rule, at its first day, carrying the sum of its occurrences. */
export const foldByRule = (items: readonly Due[]): FoldedDue[] => {
  const byRule = new Map<string, FoldedDue>();
  for (const due of items) {
    const first = byRule.get(due.ruleId);
    if (!first) {
      byRule.set(due.ruleId, {...due, more: 0, sum: due.amount});
    } else {
      first.more += 1;
      first.sum = first.sum === null || due.amount === null ? null : lessOf(first.sum, -due.amount);
    }
  }
  return [...byRule.values()];
};
