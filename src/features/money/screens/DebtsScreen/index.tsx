import {ScrollView, TouchableOpacity, View} from 'react-native';
import React, {useCallback, useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {AddFab} from '../../../../ui/atoms/AddFab';
import {HeaderContainer} from '../../../../ui/molecules/HeaderContainer';
import {AccountHeadingList, type AccountHeading} from '../../../../ui/molecules/AccountHeadingList';
import {navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Amount} from '../../../../ui/atoms/Amount';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {useThemeColors, type ThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useDataError} from '../../../../ui/hooks/useDataError';
import {useAccountRowActions} from '../../../../ui/hooks/useAccountRowActions';
import {formatBalance, standingWords} from '../../../../ui/accountWords';
import {fromMoneyUnits} from '../../../../domain/money';
import {todayIsoDay} from '../../../../domain/dates';
import {usePersonRowActions} from '../../hooks/usePersonRowActions';
import {useEditHeadings} from '../../hooks/useEditHeadings';
import {useDebts, type DebtsHeading, type DebtsRow} from './useDebts';
import {gs} from '../../../../ui/globalStyles';

/** Thunk domains the Debts tab loads from. */
const DEBTS_DOMAINS = ['debtor', 'debt', 'user'];

/** Red is what you owe, green what is owed to you (as the thesis signs a balance: below zero, you owe). */
const toneOf = (balance: number, colors: ThemeColors): string | undefined =>
  balance < 0 ? colors.accentRed : balance > 0 ? colors.accentGreen : undefined;

/**
 * The Debts tab (boards a-debts, a-free-debts). With Pro: Owed today, with
 * its two parts (thesis S5), then the owed accounts and the people together
 * under the owner's headings, each heading with its subtotal in words
 * ("Cards you owe ₹2,82,750"). Without Pro: no net worth and no accounts
 * (§1A.2), "You owe" and "Owed to you" as two tiles, the people under their
 * headings, and the sentence that says why there is no net worth. Rows add
 * up to their heading, headings to the figure above. Tap opens a row; swipe
 * right edits, left deletes (asks first). The plus adds to Debts.
 */
export const DebtsScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const {pro, ready, headings, above, below, empty} = useDebts();
  const accountActions = useAccountRowActions();
  const personActions = usePersonRowActions();
  // A failed load is not "no debts yet": the banner says so.
  const dataError = useDataError(DEBTS_DOMAINS);

  const add = useCallback(() => {
    if (pro) {
      navigate('AccountFormScreen', {side: 'owed'});
    } else {
      navigate('AddDebtorScreen');
    }
  }, [pro]);
  const editHeadings = useEditHeadings(add);

  const youOwe = fromMoneyUnits(-below);
  const owedToYou = fromMoneyUnits(above);
  const owed = fromMoneyUnits(-(above + below));

  /** A heading's subtotal in words: one part, or both when its rows have both signs (S5). */
  const subtotalOf = useCallback(
    (heading: DebtsHeading): {text: string; color?: string} => {
      if (heading.below !== 0 && heading.above !== 0) {
        return {
          text: t('accounts.owedParts', {
            owe: formatAmount(fromMoneyUnits(-heading.below)),
            owed: formatAmount(fromMoneyUnits(heading.above)),
          }),
        };
      }
      if (heading.below !== 0) {
        return {
          text: t('accounts.youOweLower', {amount: formatAmount(fromMoneyUnits(-heading.below))}),
          color: colors.accentRed,
        };
      }
      if (heading.above !== 0) {
        return {
          text: t('debtsTab.owedToYouLower', {amount: formatAmount(fromMoneyUnits(heading.above))}),
          color: colors.accentGreen,
        };
      }
      return {text: formatAmount(0)};
    },
    [t, formatAmount, colors],
  );

  const rowOf = useCallback(
    (row: DebtsRow) => {
      const amount = formatAmount(Math.abs(row.balance));
      const {account} = row;
      return {
        key: row.key,
        icon: row.icon || (row.kind === 'person' ? 'user' : 'credit-card'),
        iconColor: row.color || undefined,
        title: row.name,
        subtitle: row.subtitle,
        amount,
        amountColor: toneOf(row.balance, colors),
        accessibilityLabel: [row.name, row.subtitle, standingWords(formatAmount, 'owed', row.balance, t)].join(', '),
        onPress: () => {
          if (account) {
            navigate('AccountScreen', {accountId: account.accountId});
          } else if (pro) {
            navigate('AccountScreen', {debtorId: row.id});
          } else {
            navigate('IndividualDebtsScreen', {debtorId: row.id});
          }
        },
        onEdit: () => (account ? accountActions.edit(account) : personActions.edit(row.id)),
        onDelete: () =>
          logRejection(
            account
              ? accountActions.remove(account)
              : personActions.remove({id: row.id, name: row.name, entries: row.entries}).then(() => undefined),
          ),
        editLabel: t('common.edit'),
        deleteLabel: t('common.delete'),
        testID: `debts-${row.key}`,
      };
    },
    [formatAmount, colors, t, pro, accountActions, personActions],
  );

  const listed = useMemo(
    (): AccountHeading[] =>
      headings.map(heading => {
        const subtotal = subtotalOf(heading);
        return {
          key: heading.key,
          label: heading.label,
          subtotal: subtotal.text,
          subtotalColor: subtotal.color,
          rows: heading.rows.map(rowOf),
        };
      }),
    [headings, subtotalOf, rowOf],
  );

  const openEditHeadings = () =>
    editHeadings(
      headings.map(heading => ({
        key: heading.key,
        label: heading.label,
        count: heading.rows.length,
        rows: {accountIds: heading.accountIds, debtorIds: heading.debtorIds},
      })),
    );

  const partsLine =
    youOwe !== 0 && owedToYou !== 0
      ? t('debtsTab.owedSentence')
      : youOwe !== 0
        ? t('accounts.nothingAboveZero')
        : owedToYou !== 0
          ? t('accounts.nothingBelowZero')
          : t('debtsTab.nothingEitherWay');
  const owedLabel = t('debtsTab.owedToday', {date: formatDisplayDate(todayIsoDay(), 'dayMonth')});
  const owedFigure = formatBalance(formatAmount, owed);
  const owedColor = owed > 0 ? colors.accentRed : owed < 0 ? colors.accentGreen : colors.primaryText;

  return (
    <PrimaryView colors={colors} useBottomPadding={false} useSidePadding={false}>
      <View style={[gs.px16, gs.mb15]}>
        <HeaderContainer headerText={t('debts.title')} />
      </View>
      <View style={gs.px16}>
        <DataErrorBanner domains={DEBTS_DOMAINS} />
      </View>
      <ScrollView contentContainerStyle={[gs.px16, gs.pb100]} showsVerticalScrollIndicator={false}>
        {ready && !empty && pro ? (
          <View
            accessible
            accessibilityLabel={[
              owedLabel,
              owedFigure,
              youOwe !== 0 ? t('debtsTab.youOwePart', {amount: formatAmount(youOwe)}) : '',
              owedToYou !== 0 ? t('debtsTab.owedToYouPart', {amount: formatAmount(owedToYou)}) : '',
              partsLine,
            ]
              .filter(Boolean)
              .join(', ')}
            testID="debts-owed"
            style={[gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]}>
            <PrimaryText size={11} color={colors.secondaryText}>
              {owedLabel}
            </PrimaryText>
            <Amount size={20} weight="bold" color={owedColor}>
              {owedFigure}
            </Amount>
            {youOwe !== 0 || owedToYou !== 0 ? (
              <View style={[gs.rowBetweenCenter, gs.mt8, gs.gap8]}>
                {youOwe !== 0 ? (
                  <PrimaryText size={12} weight="semibold">
                    {t('debtsTab.youOwePart', {amount: formatAmount(youOwe)})}
                  </PrimaryText>
                ) : (
                  <View />
                )}
                {owedToYou !== 0 ? (
                  <PrimaryText size={12} weight="semibold" color={colors.accentGreen}>
                    {t('debtsTab.owedToYouPart', {amount: formatAmount(owedToYou)})}
                  </PrimaryText>
                ) : null}
              </View>
            ) : null}
            <PrimaryText size={11} color={colors.secondaryText} style={gs.mt2}>
              {partsLine}
            </PrimaryText>
          </View>
        ) : null}
        {ready && !empty && !pro ? (
          <View
            testID="debts-tiles"
            style={[gs.rowBetweenCenter, gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]}>
            <View accessible accessibilityLabel={t('debts.youOweA11y', {amount: formatAmount(youOwe)})}>
              <PrimaryText size={11} color={colors.secondaryText}>
                {t('accounts.lineYouOwe')}
              </PrimaryText>
              <Amount size={20} weight="bold" color={youOwe !== 0 ? colors.accentRed : colors.primaryText}>
                {formatAmount(youOwe)}
              </Amount>
            </View>
            <View
              accessible
              accessibilityLabel={t('debts.owedToYouA11y', {amount: formatAmount(owedToYou)})}
              style={gs.itemsEnd}>
              <PrimaryText size={11} color={colors.secondaryText}>
                {t('accounts.lineOwedToYou')}
              </PrimaryText>
              <Amount size={20} weight="bold" color={owedToYou !== 0 ? colors.accentGreen : colors.primaryText}>
                {formatAmount(owedToYou)}
              </Amount>
            </View>
          </View>
        ) : null}
        <AccountHeadingList headings={listed} />
        {!empty ? (
          <View style={[gs.row, gs.justifyEnd, gs.mt8]}>
            <TouchableOpacity
              onPress={openEditHeadings}
              accessibilityRole="button"
              accessibilityLabel={t('debtsTab.editHeadings')}
              testID="edit-headings"
              style={gs.minTouch}>
              <PrimaryText size={12} weight="medium">
                {t('debtsTab.editHeadings')}
              </PrimaryText>
            </TouchableOpacity>
          </View>
        ) : null}
        {!empty && !pro ? (
          <PrimaryText size={11} color={colors.secondaryText} style={gs.px3}>
            {t('debtsTab.noNetWorth')}
          </PrimaryText>
        ) : null}
        {empty && ready && !dataError ? <EmptyState colors={colors} type={'Debts'} /> : null}
      </ScrollView>
      <AddFab kind="person" onPress={add} label={t('debts.addToDebts')} colors={colors} />
    </PrimaryView>
  );
};
