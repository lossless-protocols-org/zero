import React from 'react';
import {useTranslation} from 'react-i18next';
import {AccountListRow} from './AccountListRow';
import {useThemeColors} from '../hooks/useThemeColors';
import {useFormatAmount} from '../hooks/useFormatAmount';
import {
  SETTLEMENT_DESCRIPTION,
  displayAccountName,
  displayCategoryName,
  displayDebtDescription,
} from '../../i18n/displayNames';
import type {AccountCount, AccountEntry} from '../../data/services/netWorthService';
import {formatBalance, signedAmount} from '../accountWords';

interface AccountEntryRowProps {
  entry: AccountEntry;
  /** What the entry did to the balance; for a count, its gap. */
  effect: number;
  /** A count's standing reading, when the entry is one. */
  count?: AccountCount;
  onPress: () => void;
  /** Swipe right (A1, SD V2 §9.1): opens the entry where it is edited. */
  onEdit?: () => void;
  /** Swipe left; the caller asks first. Left out: the row does not delete by swipe. */
  onDelete?: () => void;
  /** A person's row names the account the money went through; false where accounts are not shown (Free). */
  throughAccount?: boolean;
  /**
   * An owed account (a card, a loan): figures in what-you-owe terms (D1, rulings D-B and D-O), so a
   * charge reads + and a payment −, and a count reads what you owed. Not for a person.
   */
  owedTerms?: boolean;
}

/** A debt row written by Settle up (stored in English, M32). */
export const isSettlementEntry = (entry: AccountEntry): boolean => entry.note === SETTLEMENT_DESCRIPTION;

/**
 * One line of an account's (or a person's) entries (boards a-account,
 * a-priced, a-person): an expense by its title and category; a move as "To
 * X" or "From X" with "Move" and its note, so a card bill is never read as
 * spending; a count as what was checked: "Matched" at no gap, else its gap
 * as a check gap or a value change (A1, ruling D-J). The figure is what the
 * line did to the balance. Rows swipe: right edits, left deletes.
 */
export const AccountEntryRow: React.FC<AccountEntryRowProps> = ({
  entry,
  effect,
  count,
  onPress,
  onEdit,
  onDelete,
  throughAccount = true,
  owedTerms = false,
}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const category = entry.category ? displayCategoryName(entry.category.name, t) : '';
  // A debt's stored words ("Settled up") are shown in the user's language (M32); a typed note as typed.
  const note = displayDebtDescription(entry.note ?? '', t);
  const moveLine = note ? t('accounts.moveWithNote', {note}) : t('accounts.moveWord');
  const other = displayAccountName(entry.label, t);
  // Owed terms turn every figure's sign: what you owe going up reads +.
  const turn = owedTerms ? -1 : 1;
  const personAmount = formatAmount(Math.abs(entry.amount));
  const shape = ((): {title: string; subtitle: string; icon: string; iconColor?: string} => {
    switch (entry.kind) {
      case 'expense':
        return {
          title: entry.label,
          subtitle: category,
          icon: entry.category?.icon ?? '',
          iconColor: entry.category?.color,
        };
      case 'refund':
        return {
          title: entry.label,
          subtitle: [t('accounts.moneyBack'), category].filter(Boolean).join(' · '),
          icon: 'undo-2',
          iconColor: colors.positive,
        };
      case 'income':
        return {
          title: entry.label || t('accounts.incomeLine'),
          subtitle: [t('accounts.incomeLine'), category].filter(Boolean).join(' · '),
          icon: entry.category?.icon ?? 'banknote',
          iconColor: entry.category?.color,
        };
      case 'transferOut':
      case 'lent':
        return {title: t('accounts.transferOut', {name: other}), subtitle: moveLine, icon: 'arrow-left-right'};
      case 'transferIn':
      case 'borrowed':
        return {title: t('accounts.transferIn', {name: other}), subtitle: moveLine, icon: 'arrow-left-right'};
      // D6: a person's row says what happened; a settlement only that it settled (a let-go one looks the same).
      case 'personIn':
      case 'personOut': {
        if (isSettlementEntry(entry)) {
          return {title: t('accounts.settledUpRow', {amount: personAmount}), subtitle: '', icon: 'check'};
        }
        const lent = entry.kind === 'personIn';
        const title = !throughAccount
          ? t(lent ? 'debts.youLentTitle' : 'debts.youBorrowedTitle', {amount: personAmount})
          : lent
            ? t('accounts.personLentFrom', {amount: personAmount, account: other})
            : t('accounts.personBorrowedTo', {amount: personAmount, account: other});
        return {title, subtitle: note, icon: 'arrow-left-right'};
      }
      case 'checkpoint':
        return {
          // D1: a balance below zero keeps its true minus (formatBalance); in owed terms, what you owed.
          title: owedTerms
            ? t('accounts.checkedOwedLine', {amount: formatBalance(formatAmount, -entry.amount)})
            : t('accounts.checkedLine', {amount: formatBalance(formatAmount, entry.amount)}),
          subtitle: !count
            ? t('accounts.countSetAside')
            : count.gap === 0
              ? t('accounts.countMatched')
              : count.kind === 'revaluation'
                ? t('accounts.countValueChange', {amount: signedAmount(formatAmount, turn * count.gap)})
                : t('accounts.countCheckGap', {amount: signedAmount(formatAmount, turn * count.gap)}),
          icon: 'check',
          iconColor: colors.positive,
        };
    }
  })();
  return (
    <AccountListRow
      icon={shape.icon}
      iconColor={shape.iconColor ?? colors.secondaryText}
      title={shape.title}
      subtitle={shape.subtitle}
      amount={signedAmount(formatAmount, turn * effect)}
      // A card's charge is no gain: in owed terms every figure is ink.
      amountColor={effect > 0 && !owedTerms ? colors.positive : colors.primaryText}
      onPress={onPress}
      onEdit={onEdit}
      onDelete={onDelete}
    />
  );
};
