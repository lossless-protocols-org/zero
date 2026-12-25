import {MAX_TEXT} from './limits';
import type {CheckpointKind} from './types';

/**
 * The stored account types (3.0, ZERO_3.0_PRO.md §5). They are the behaviour
 * key: what the user sees is the class below. A card and a loan are
 * liabilities: their balance is normally below zero and reads as "you owe".
 * An investment holds the value the user types; zero never asks for a fund,
 * a quantity or a price. `loan` joined in the held-and-owed model
 * (ZERO_3.0_TO_FIX_APPROVED.md A2); the list only ever grows.
 */
export const ACCOUNT_TYPES = ['cash', 'bank', 'card', 'wallet', 'investment', 'other', 'loan'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

/**
 * The four things an account can be to its owner (approved model A2/A3),
 * one word each. Every sum in the app reads the class, never the kind:
 * - spend: money to use today (cash, bank, wallet, and the old "other");
 * - save: money put away (investments, deposits);
 * - card: borrowed each time it pays, and can pay;
 * - loan: borrowed once and paid off, and cannot pay.
 * @internal Exported so tests can walk every class.
 */
export const ACCOUNT_CLASSES = ['spend', 'save', 'card', 'loan'] as const;
export type AccountClass = (typeof ACCOUNT_CLASSES)[number];

/** The one place a stored type becomes a class. */
export const classOf = (type: AccountType): AccountClass => {
  if (type === 'card' || type === 'loan') {
    return type;
  }
  return type === 'investment' ? 'save' : 'spend';
};

/** Money is held or owed, nothing else: net worth is the first less the second. */
export type AccountSide = 'held' | 'owed';
export const sideOf = (accountClass: AccountClass): AccountSide =>
  accountClass === 'card' || accountClass === 'loan' ? 'owed' : 'held';

/** True for a card or a loan: its balance is what is owed, stored below zero. */
export const isOwedType = (type: AccountType): boolean => sideOf(classOf(type)) === 'owed';

/**
 * Whether an account is listed: every open one, and a closed one that still
 * holds or owes money. The totals count every account, closed ones too
 * (netWorthService), so the rows on screen must add up to them (round three,
 * the thesis: every figure is the sum of rows you can see).
 */
export const isListed = (account: {readonly active: boolean; readonly balance: number}): boolean =>
  account.active || account.balance !== 0;

/**
 * An expense can be paid from money to spend or from a card; never from a
 * loan, from savings, or from a held account the owner said is not paid
 * with (`other`, the account form's "I pay with this" off; build brief 2026-11-22).
 */
export const canPayFrom = (type: AccountType): boolean => {
  const accountClass = classOf(type);
  return (accountClass === 'spend' && type !== 'other') || accountClass === 'card';
};

/**
 * What an expense (and so a refund of it) may be recorded on: an account that
 * pays (`canPayFrom`), or a loan, which interest and fees are charged to
 * (approved A4, opened from Check balance on the loan). Never savings or a
 * held account not paid with (approved A2).
 */
export const canTakeExpense = (type: AccountType): boolean => canPayFrom(type) || classOf(type) === 'loan';

/**
 * The default account takes every entry that names none (an expense, money
 * in, a free lend or borrow, a "let it go" settle; design §19 G2), so it is
 * held and paid with: money to spend, never a card, a loan, savings or a held
 * account not paid with.
 */
export const canBeDefault = (type: AccountType): boolean => classOf(type) === 'spend' && type !== 'other';

/** The stored type a new account of a class takes. A spend account's follows its kind (below). */
const TYPE_OF_CLASS: Record<Exclude<AccountClass, 'spend'>, AccountType> = {
  save: 'investment',
  card: 'card',
  loan: 'loan',
};

/**
 * The user's own one-word label for an account ("Bank", "Gold", "Later").
 * It decides the icon, the sub-heading and a subtotal. No sum reads it.
 */
export const ACCOUNT_KIND_MAX = 20;

/** The kind as stored: trimmed, inner runs of space made one. */
export const cleanAccountKind = (kind: string): string => kind.trim().replace(/\s+/g, ' ');

/** Two kinds that read the same are one kind. */
export const accountKindKey = (kind: string): string => cleanAccountKind(kind).toLocaleLowerCase('en');

/** Empty, or one short label. */
export const isValidAccountKind = (kind: string): boolean => cleanAccountKind(kind).length <= ACCOUNT_KIND_MAX;

/**
 * The stored type for a new or edited account of `accountClass` whose kind
 * reads `kind`: a spend account called Cash or Wallet keeps the type old
 * backups and older apps know; any other word is a bank-like place.
 */
export const storedTypeFor = (accountClass: AccountClass, kind: string): AccountType => {
  if (accountClass !== 'spend') {
    return TYPE_OF_CLASS[accountClass];
  }
  const key = accountKindKey(kind);
  return key === 'cash' || key === 'wallet' ? key : 'bank';
};

/** A stored type as the app reads it: anything unknown (a hand-edited backup) is 'other'. */
export const toAccountType = (value: string): AccountType =>
  (ACCOUNT_TYPES as readonly string[]).includes(value) ? (value as AccountType) : 'other';

/**
 * The longest account name the form accepts. Far under the backup's own
 * bound (MAX_TEXT), which a restored name may use; the service refuses past that.
 */
export const ACCOUNT_NAME_MAX = 25;

/** The name as stored: surrounding space removed. */
export const cleanAccountName = (name: string): string => name.trim();

/**
 * Two names that read the same are one name: backups refer to accounts by
 * name, so two accounts called "Savings" and "savings " would be one on
 * restore, and every transfer between them would be refused as a transfer
 * to itself (P7 review).
 */
export const accountNameKey = (name: string): string => cleanAccountName(name).toLocaleLowerCase('en');

/** Non-empty after trimming, and within the bound a backup row may carry. */
export const isValidAccountName = (name: string): boolean => {
  const clean = cleanAccountName(name);
  return clean.length > 0 && clean.length <= MAX_TEXT;
};

/** Which of the four net-worth lines an account's balance lands on (design §2.1). */
export type PositionLine = 'cashAndBank' | 'investments' | 'youOwe' | 'owedToYou';

/**
 * Money to spend is its own line, below zero included (an overdraft is
 * still the account's own balance). Money put away is its own line. A card
 * or a loan is what you owe while its balance is below zero; paid beyond
 * nothing, the lender owes you, exactly as a person whose tally flips, and
 * it is never counted as money in hand (approved model A2).
 */
export const positionLineOf = (type: AccountType, balanceUnits: number): PositionLine => {
  const accountClass = classOf(type);
  if (accountClass === 'save') {
    return 'investments';
  }
  if (accountClass === 'spend') {
    return 'cashAndBank';
  }
  return balanceUnits < 0 ? 'youOwe' : 'owedToYou';
};

/** A stored checkpoint kind as the app reads it: anything unknown is an adjustment, the neutral reading. */
export const toCheckpointKind = (value: string): CheckpointKind =>
  value === 'revaluation' ? 'revaluation' : 'adjustment';

/** A checkpoint's kind follows its account: an investment's gap is a value change (R15), any other an adjustment. */
export const checkpointKindFor = (type: AccountType): CheckpointKind =>
  type === 'investment' ? 'revaluation' : 'adjustment';

/** Thesis section 4: an account whose worth is set by a market price. In zero, the stored type `investment`. */
export const isPricedType = (type: AccountType): boolean => type === 'investment';

/** Held or owed, read from the stored type (the thesis's mark; R21). */
export const sideOfType = (type: AccountType): AccountSide => sideOf(classOf(type));

/**
 * What the one account form asks (build brief 2026-11-22), and the stored
 * type it maps to, with no schema change:
 * - held and priced: `investment`;
 * - held, not priced, paid with: cash, wallet or bank by its heading (storedTypeFor);
 * - held, not priced, not paid with: `other`;
 * - owed, paid with: `card`; owed, not paid with: `loan`. Nothing owed is priced.
 */
export interface AccountMarks {
  side: AccountSide;
  priced: boolean;
  paysWith: boolean;
}

export const storedTypeOfMarks = (marks: AccountMarks, heading: string): AccountType => {
  if (marks.side === 'owed') {
    return marks.paysWith ? 'card' : 'loan';
  }
  if (marks.priced) {
    return 'investment';
  }
  return marks.paysWith ? storedTypeFor('spend', heading) : 'other';
};

/** The marks a stored type stands for: the account form's switches when it edits an account. */
export const marksOfType = (type: AccountType): AccountMarks => ({
  side: sideOfType(type),
  priced: isPricedType(type),
  paysWith: canPayFrom(type),
});

/** The heading a stored type is listed under when its account has no heading of its own (build brief). */
export type HeadingPreset = 'bank' | 'cash' | 'wallet' | 'other' | 'funds' | 'cards' | 'loans';
export const headingPresetOf = (type: AccountType): HeadingPreset => {
  switch (type) {
    case 'bank':
    case 'cash':
    case 'wallet':
    case 'other':
      return type;
    case 'investment':
      return 'funds';
    case 'card':
      return 'cards';
    case 'loan':
      return 'loans';
  }
};

/**
 * A person's balance in units, read the thesis's way (design §2.1
 * PersonBalance): lendings to them less borrowings from them. Above zero they
 * owe you; below zero you owe them. `borrow` says which a row is (domain/debtType).
 */
export const personBalanceUnits = (rows: ReadonlyArray<{units: number; borrow: boolean}>): number =>
  rows.reduce((sum, row) => sum + (row.borrow ? -row.units : row.units), 0);

/** One person as they stand at the end of a day: balance in units, the day of their last row, how many rows. */
export interface PersonStanding {
  units: number;
  /** 'YYYY-MM-DD', or '' when no row is on or before the day. */
  last: string;
  entries: number;
}

/**
 * Every person's standing at the end of `asOf`, by debtor id (NEW-17): the
 * one reading Debts and Net worth share, so their Owed agree. A row dated
 * after `asOf` (only a restore can bring one) is not counted yet.
 */
export const personStandingsOf = (
  rows: ReadonlyArray<{debtorId: string; units: number; borrow: boolean; day: string}>,
  asOf: string,
): Map<string, PersonStanding> => {
  const byPerson = new Map<string, PersonStanding>();
  for (const row of rows) {
    if (row.day > asOf) {
      continue;
    }
    const found = byPerson.get(row.debtorId) ?? {units: 0, last: '', entries: 0};
    byPerson.set(row.debtorId, {
      units: found.units + personBalanceUnits([row]),
      last: row.day > found.last ? row.day : found.last,
      entries: found.entries + 1,
    });
  }
  return byPerson;
};

/**
 * A person over the days after `after` up to `to` (thesis F7, a person is
 * an account): both end balances and the moves between them. Every row with
 * a person is a move (G2 reading (a)); a person has no In, Out or gap.
 * Units; `day` is the row's day ('YYYY-MM-DD').
 */
export interface PersonPeriod {
  start: number;
  end: number;
  moves: number;
}

export const personPeriodOf = (
  rows: ReadonlyArray<{units: number; borrow: boolean; day: string}>,
  after: string,
  to: string,
): PersonPeriod => {
  const upTo = (day: string) => personBalanceUnits(rows.filter(row => row.day <= day));
  const start = upTo(after);
  const end = upTo(to);
  return {start, end, moves: end - start};
};
