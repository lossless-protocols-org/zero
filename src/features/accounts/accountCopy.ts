import type {ParseKeys} from 'i18next';
import type {AccountClass, AccountSide, AccountType} from '../../domain/accounts';

/** The icon a new account of each stored type starts with (all in the icon registry). */
export const ACCOUNT_TYPE_ICON: Record<AccountType, string> = {
  cash: 'wallet',
  bank: 'landmark',
  card: 'credit-card',
  wallet: 'wallet',
  investment: 'trending-up',
  other: 'piggy-bank',
  loan: 'hand-coins',
};

/** What setting an account's balance by hand is called, by its class: three acts on one engine. */
export const CHECK_LABEL: Record<AccountClass, ParseKeys> = {
  spend: 'accounts.reconcile',
  card: 'accounts.checkOwed',
  loan: 'accounts.checkOwed',
  save: 'accounts.updateValue',
};

/**
 * A signed amount as typed: '-1200.50', '1200,5', '−300'. A comma is the
 * decimal mark, as it is on the keyboards of most of Europe and Latin
 * America; grouping marks are not read, by the rule every amount field in
 * the app follows (domain/amountInput.ts). Before the world review (W5) a
 * comma was dropped as grouping, so '1200,50' became 120,050 without a word.
 * NaN for anything else.
 */
export const parseSignedAmount = (text: string): number => {
  const clean = text.replace(/\s/g, '').replace('−', '-').replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(clean) ? Number(clean) : Number.NaN;
};

/** What the Move form knows of one end, enough to choose its rule line. */
interface MoveEndKind {
  kind: 'account' | 'person';
  side: AccountSide;
  /** An owed account that is not a card. */
  loan: boolean;
}

/**
 * The Move form's one rule line, chosen by the kinds of its two ends (F26,
 * owner §5 #18; P5-F4). A person at either end is lending or borrowing; a
 * loan at either end is a repayment (it used to get the lending words); a
 * card in To is a bill. Two own accounts get none: the after line already
 * says the totals do not change (P5-T6). Null until both ends are picked.
 */
export const moveRuleKey = (
  from: MoveEndKind | undefined,
  to: MoveEndKind | undefined,
): 'accounts.moveLinePerson' | 'accounts.moveLineLoan' | 'accounts.moveFootCard' | null => {
  if (!from || !to) {
    return null;
  }
  if (from.kind === 'person' || to.kind === 'person') {
    return 'accounts.moveLinePerson';
  }
  if (from.loan || to.loan) {
    return 'accounts.moveLineLoan';
  }
  return to.side === 'owed' ? 'accounts.moveFootCard' : null;
};
