import type {ParseKeys, TFunction} from 'i18next';
import {
  builtInKindOf,
  cleanAccountKind,
  headingPresetOf,
  type AccountClass,
  type AccountSide,
  type AccountType,
  type BuiltInKind,
  type HeadingPreset,
} from '../domain/accounts';

/**
 * The words the held-and-owed model shows (approved A2/A3): one word per
 * class, used as the section headings on the Money and Debts tabs and as the
 * choice on the account form. Shared by every feature that lists accounts.
 */
export const CLASS_LABEL: Record<AccountClass, ParseKeys> = {
  spend: 'accounts.classSpend',
  save: 'accounts.classSave',
  card: 'accounts.classCard',
  loan: 'accounts.classLoan',
};

/** What each class means, in a line, under the choice on the form. */
export const CLASS_MEANING: Record<AccountClass, ParseKeys> = {
  spend: 'accounts.meansSpend',
  save: 'accounts.meansSave',
  card: 'accounts.meansCard',
  loan: 'accounts.meansLoan',
};

/** The icon a class is drawn with where no account's own icon applies. */
export const CLASS_ICON: Record<AccountClass, string> = {
  spend: 'wallet',
  save: 'trending-up',
  card: 'credit-card',
  loan: 'hand-coins',
};

const BUILT_IN_KIND_LABEL: Record<BuiltInKind, ParseKeys> = {
  cash: 'accounts.typeCash',
  bank: 'accounts.typeBank',
  wallet: 'accounts.typeWallet',
  credit: 'accounts.kindCredit',
};

/**
 * The label an account's kind is shown under: the user's own word, else the
 * one its stored type stands for, else none (''). Display only.
 */
export const kindLabelOf = (account: {type: AccountType; kind: string}, t: TFunction): string => {
  const own = cleanAccountKind(account.kind);
  if (own) {
    return own;
  }
  const builtIn = builtInKindOf(account.type);
  return builtIn ? t(BUILT_IN_KIND_LABEL[builtIn]) : '';
};

/** A balance as read: below zero with a minus sign, else as it is. `format` formats a non-negative amount. */
export const formatBalance = (format: (amount: number) => string, amount: number): string =>
  amount < 0 ? `−${format(-amount)}` : format(amount);

const HEADING_PRESET_LABEL: Record<HeadingPreset, ParseKeys> = {
  bank: 'accounts.typeBank',
  cash: 'accounts.typeCash',
  wallet: 'accounts.typeWallet',
  other: 'accounts.headOther',
  funds: 'accounts.kindFunds',
  cards: 'accounts.headCards',
  loans: 'accounts.headLoans',
};

/**
 * The heading an account is listed under on Money and Debts ("List under",
 * build brief 2026-11-22): the owner's own word, else the preset its stored
 * type stands for (Bank, Cash, Wallet, Other, Funds, Cards, Loans). A group
 * changes no number but its own subtotal (R20).
 */
export const headingOf = (account: {type: AccountType; kind: string}, t: TFunction): string =>
  cleanAccountKind(account.kind) || t(HEADING_PRESET_LABEL[headingPresetOf(account.type)]);

/** The word over a balance: what you hold, what you owe, or what is owed to you (boards a-account, a-card, a-person). */
export type BalanceWord = 'balance' | 'youOwe' | 'owesYou';
export const balanceWordOf = (side: AccountSide, balance: number): BalanceWord => {
  if (side === 'held' || balance === 0) {
    return 'balance';
  }
  return balance < 0 ? 'youOwe' : 'owesYou';
};

/**
 * A balance with its word where the word is needed, as the Move form and its
 * "After this:" line read: "₹57,596", "you owe ₹3,180", "owes you ₹14,000".
 */
export const standingWords = (
  format: (amount: number) => string,
  side: AccountSide,
  balance: number,
  t: TFunction,
): string => {
  const word = balanceWordOf(side, balance);
  if (word === 'youOwe') {
    return t('accounts.youOweLower', {amount: format(-balance)});
  }
  if (word === 'owesYou') {
    return t('accounts.owesYouLower', {amount: format(balance)});
  }
  return formatBalance(format, balance);
};

/** A priced account as thesis S7 needs it said: the day of its last count, and whether entries follow it. */
export interface PricedState {
  name: string;
  /** The day of its latest standing count on or before today; null: never checked. */
  anchorDate: string | null;
  entriesSince: boolean;
}

/** Names as one list: "A", "A and B", "A, B and C" (a whole key, so a translator orders it). */
const listOf = (names: readonly string[], t: TFunction): string => {
  const last = names[names.length - 1] ?? '';
  return names.length < 2 ? last : t('accounts.namesAnd', {names: names.slice(0, -1).join(', '), last});
};

/**
 * Thesis S7 beside a sum that holds priced accounts, one sentence per day
 * they were last counted and whether entries follow it: "Mutual funds, Fixed
 * deposit: value as checked 1 Nov." ('short', the Money tab; it adds ", with
 * entries since" only when there are) or "Mutual funds and Fixed deposit:
 * value as checked 1 Nov, no entries since." ('long', Net worth). '' when
 * there is no priced account.
 */
export const pricedSentence = (
  priced: readonly PricedState[],
  style: 'short' | 'long',
  t: TFunction,
  formatDay: (day: string) => string,
): string => {
  const groups: Array<{key: string; state: PricedState; names: string[]}> = [];
  for (const state of priced) {
    const key = `${state.anchorDate ?? ''}|${state.entriesSince ? 'moved' : ''}`;
    const found = groups.find(group => group.key === key);
    if (found) {
      found.names.push(state.name);
    } else {
      groups.push({key, state, names: [state.name]});
    }
  }
  return groups
    .map(({state, names}) => {
      const list = style === 'long' ? listOf(names, t) : names.join(', ');
      if (state.anchorDate === null) {
        return t('accounts.pricedNever', {names: list});
      }
      const date = formatDay(state.anchorDate);
      if (state.entriesSince) {
        return t('accounts.pricedCheckedMoved', {names: list, date});
      }
      return style === 'short'
        ? t('accounts.pricedChecked', {names: list, date})
        : t('accounts.pricedCheckedQuiet', {names: list, date});
    })
    .join(' ');
};
