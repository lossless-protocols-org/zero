import type {DebtType} from './types';
import {fromMoneyUnits, toMoneyUnits} from './money';
import {PERSON_ICON} from './people';

/**
 * Debt rows carry a free-text `type`. The app writes exactly 'Borrow' or
 * 'Lend', but imports accept any string, and before 2.7.0 every screen agreed
 * on how to treat the unknowns EXCEPT the per-person view, which filtered
 * `=== 'Borrow'` / `=== 'Lend'` and so showed an imported "borrowing" row in
 * no tab at all while still counting it in the totals.
 *
 * One rule, used everywhere: a row is a borrowing when its type says so;
 * everything else is a lending. Totals, lists and colours all read this.
 */
export const BORROW = 'Borrow' satisfies DebtType;
export const LEND = 'Lend' satisfies DebtType;

export const isBorrowType = (type: string | undefined | null): boolean =>
  typeof type === 'string' && type.trim().toLowerCase().startsWith('borrow');

/** Canonical form for storage: 'Borrow' | 'Lend'. Unknown spellings fold into the two. */
export const normalizeDebtType = (type: string | undefined | null): DebtType => (isBorrowType(type) ? BORROW : LEND);

interface DebtRow {
  amount: number;
  type?: string | null;
}

const signedUnits = (row: DebtRow): number =>
  isBorrowType(row.type) ? toMoneyUnits(row.amount) : -toMoneyUnits(row.amount);

/**
 * What you owe minus what you are owed: positive means you owe, negative means
 * you are owed, exactly 0 means settled. Added in money units, never floats:
 * 10.10 + 20.20 borrowed against 30.30 lent is 0 here, while the float sum is
 * 3.5e-15, which read as "You owe ₹0" and let "Mark as paid" write a ₹0 row
 * (audit 2026-11-08 §3.1). The one way any screen nets debts.
 */
export const netDebt = (rows: ReadonlyArray<DebtRow>): number =>
  fromMoneyUnits(rows.reduce((units, row) => units + signedUnits(row), 0));

/**
 * The free app's simple card and loan tallies (approved model A2): a debtor
 * of one of the kinds 2.8 offered beside Person (assets/jsons/
 * defaultDebtAccounts.json). Not "any type but Person": since 3.0 a
 * person's `type` is the heading the owner lists them under ("Friends"), so "not
 * Person" no longer means a tally (audit 2026-11-29, A2 reachability).
 */
const TALLY_KINDS: ReadonlySet<string> = new Set(['Credit Card', 'Emi', 'Loan', 'Other']);

/** @internal Used by isTally; tests check the kinds alone. */
export const isTallyKind = (type: string): boolean => TALLY_KINDS.has(type);

/**
 * Whether a debtor row is one of those tallies (audit 2026-12-24, B114). The kind alone does not
 * say: a 3.0 heading is the owner's own word, stored in the same `type`, and may be spelled
 * "Other" or "Loan". The row's icon keeps the two apart: 2.8 stored the kind's own icon with a
 * tally (or none, in older data), and 3.0 stores the person icon with every person it adds and
 * never changes an icon on an edit.
 */
export const isTally = (debtor: {type: string; icon?: string | null}): boolean =>
  isTallyKind(debtor.type) && debtor.icon !== PERSON_ICON;
