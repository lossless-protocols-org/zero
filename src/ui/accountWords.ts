import type {ParseKeys, TFunction} from 'i18next';
import {
  cleanAccountKind,
  headingPresetOf,
  type AccountClass,
  type AccountSide,
  type AccountType,
  type HeadingPreset,
} from '../domain/accounts';
import type {ThemeColors} from './context/ThemeContext';

/**
 * The one tone rule for a signed figure (X20): `owed` below zero, `positive` above,
 * and no tone (undefined: the caller's neutral ink) at zero, including −0.
 */
export const toneOf = (value: number, colors: Pick<ThemeColors, 'owed' | 'positive'>): string | undefined =>
  value < 0 ? colors.owed : value > 0 ? colors.positive : undefined;

/**
 * U+2060 WORD JOINER: between a sign and its figure, so a line never breaks
 * between them ("−" then "₹" may break by Unicode line breaking; F91, F117).
 * Draws nothing and is not read aloud.
 */
const SIGN_JOINER = '\u2060';

/**
 * The sign a figure is shown with, chosen after rounding (B15, F89): an
 * amount that prints as zero in its currency (−0.40 yen is "¥0") has none.
 */
const signOf = (format: (amount: number) => string, amount: number): 1 | -1 | 0 =>
  amount === 0 || format(Math.abs(amount)) === format(0) ? 0 : amount < 0 ? -1 : 1;

const balanceText = (format: (amount: number) => string, amount: number, joiner: string): string =>
  signOf(format, amount) < 0 ? `−${joiner}${format(-amount)}` : format(Math.abs(amount));

/** A balance as read on screen: below zero with a minus sign, else as it is. `format` formats a non-negative amount. */
export const formatBalance = (format: (amount: number) => string, amount: number): string =>
  balanceText(format, amount, SIGN_JOINER);

/**
 * `formatBalance` for text that leaves the app (the PDF; contracts/report-doc.json):
 * no word joiner, which a reader outside the app has no use for.
 */
export const formatBalancePlain = (format: (amount: number) => string, amount: number): string =>
  balanceText(format, amount, '');

/** An amount with its direction shown: "+₹2,400", "−₹300", "₹0". `format` formats a non-negative amount. */
export const signedAmount = (format: (amount: number) => string, amount: number): string => {
  const sign = signOf(format, amount);
  if (sign === 0) {
    return format(0);
  }
  return `${sign > 0 ? '+' : '−'}${SIGN_JOINER}${format(Math.abs(amount))}`;
};

/** The icon a class is drawn with where no account's own icon applies. */
export const CLASS_ICON: Record<AccountClass, string> = {
  spend: 'wallet',
  save: 'trending-up',
  card: 'credit-card',
  loan: 'hand-coins',
};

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
