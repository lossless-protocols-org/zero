import React from 'react';
import {StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {SummaryFigure} from './SummaryFigure';
import {useThemeColors} from '../hooks/useThemeColors';
import {useFormatAmount} from '../hooks/useFormatAmount';
import type {AccountView} from '../hooks/usePersonDetail';
import {balanceWordOf, formatBalance, toneOf} from '../accountWords';
import {formatDisplayDate} from '../../platform/dateFormat';
import {formatDate} from '../../domain/dates';
import {RADIUS, SPACE} from '../globalStyles';

/**
 * The top of an account's or a person's screen (design audit 2026-12, D19,
 * N5, D7): its balance today as the one SummaryFigure, with the word that
 * says which way it stands ("You owe", "Owes you"), the check status as the
 * companion (P5-A1), an owed account's next bill or repayment (D15) and the
 * actions under it (Pills, A3). A person with nothing between you reads just
 * that, with no figure (D21); a card or a loan at zero still says what you
 * owe, ₹0 (D14).
 */
export const AccountHead: React.FC<{
  view: AccountView;
  companion?: string;
  /** A quiet line under the companion: "Repayment ₹12,832 on 4 Jan" (D15). */
  note?: string;
  /** A chip before the note when it needs the owner ("Needs you"), as Debts' rows draw it (D11). */
  noteTag?: string;
  children?: React.ReactNode;
}> = ({view, companion, note, noteTag, children}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const date = formatDisplayDate(formatDate(undefined), 'dayMonth');
  // D14: an owed card or loan at zero is still "You owe", ₹0; Debts' rows keep balanceWordOf's "balance".
  const owedAccount = view.side === 'owed' && view.type !== null;
  const word = owedAccount && view.balance === 0 ? 'youOwe' : balanceWordOf(view.side, view.balance);
  const nothingBetween = view.type === null && view.balance === 0;
  const label = nothingBetween
    ? t('debtsTab.nothingBetween')
    : word === 'youOwe'
      ? t('accounts.youOweToday', {date})
      : word === 'owesYou'
        ? t('accounts.owesYouToday', {date})
        : t('accounts.balanceToday', {date});
  // The word carries the direction, so an owed figure reads positive (D-B); a plain balance keeps its sign.
  const figure = nothingBetween
    ? undefined
    : word === 'balance'
      ? formatBalance(formatAmount, view.balance)
      : formatAmount(Math.abs(view.balance));
  const figureColor =
    view.balance === 0
      ? colors.primaryText
      : word === 'youOwe'
        ? colors.owed
        : word === 'owesYou'
          ? colors.positive
          : toneOf(view.balance, colors);
  return (
    <SummaryFigure
      testID="account-balance"
      label={label}
      figure={figure}
      figureColor={figureColor}
      companion={companion}>
      {note ? (
        <View style={styles.note} testID="account-next-move">
          {noteTag ? (
            <View style={[styles.tag, {backgroundColor: colors.attention}]}>
              <PrimaryText token="micro" color={colors.onInk}>
                {noteTag}
              </PrimaryText>
            </View>
          ) : null}
          <PrimaryText token="meta" color={colors.secondaryText} style={styles.noteText}>
            {note}
          </PrimaryText>
        </View>
      ) : null}
      {children ? <View style={styles.actions}>{children}</View> : null}
    </SummaryFigure>
  );
};

const styles = StyleSheet.create({
  note: {flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginTop: SPACE.xs},
  noteText: {flexShrink: 1},
  tag: {paddingHorizontal: SPACE.sm, paddingVertical: 2, borderRadius: RADIUS.sm},
  // A Pill's slop is 6 up and down: a wrapped row is 12 apart, so no two targets overlap (D4).
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: SPACE.sm,
    rowGap: SPACE.md,
    marginTop: SPACE.md,
  },
});
