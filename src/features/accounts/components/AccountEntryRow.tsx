import React from 'react';
import {useTranslation} from 'react-i18next';
import {AccountListRow} from '../../../ui/molecules/AccountListRow';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {displayAccountName, displayCategoryName, displayDebtDescription} from '../../../i18n/displayNames';
import type {AccountCount, AccountEntry} from '../../../data/services/netWorthService';
import {signedAmount} from '../accountCopy';

interface AccountEntryRowProps {
  entry: AccountEntry;
  /** What the entry did to the balance; for a count, its gap. */
  effect: number;
  /** A count's standing reading, when the entry is one. */
  count?: AccountCount;
  onPress: () => void;
}

/**
 * One line of an account's (or a person's) entries (boards a-account,
 * a-priced, a-person): an expense by its title and category; a move as "To
 * X" or "From X" with "Move" and its note, so a card bill is never read as
 * spending; a count as what was checked, with its gap as value change or
 * Unexplained. The figure is what the line did to the balance.
 */
export const AccountEntryRow: React.FC<AccountEntryRowProps> = ({entry, effect, count, onPress}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const category = entry.category ? displayCategoryName(entry.category.name, t) : '';
  // A debt's stored words ("Settled up") are shown in the user's language (M32); a typed note as typed.
  const note = displayDebtDescription(entry.note ?? '', t);
  const moveLine = note ? t('accounts.moveWithNote', {note}) : t('accounts.moveWord');
  const other = displayAccountName(entry.label, t);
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
          iconColor: colors.accentGreen,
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
      case 'personOut':
        return {title: t('accounts.transferOut', {name: other}), subtitle: moveLine, icon: 'arrow-left-right'};
      case 'transferIn':
      case 'borrowed':
      case 'personIn':
        return {title: t('accounts.transferIn', {name: other}), subtitle: moveLine, icon: 'arrow-left-right'};
      case 'checkpoint':
        return {
          title: t('accounts.checkedLine', {amount: formatAmount(entry.amount)}),
          subtitle: !count
            ? t('accounts.countSetAside')
            : count.kind === 'revaluation'
              ? t('accounts.valueChange')
              : t('accounts.unexplained'),
          icon: 'check',
          iconColor: colors.accentGreen,
        };
    }
  })();
  return (
    <AccountListRow
      icon={shape.icon}
      iconColor={shape.iconColor ?? colors.secondaryText}
      title={shape.title}
      subtitle={shape.subtitle}
      amount={signedAmount(formatAmount, effect)}
      amountColor={effect > 0 ? colors.accentGreen : colors.primaryText}
      onPress={onPress}
    />
  );
};
