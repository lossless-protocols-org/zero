import {ScrollView, TouchableOpacity, View} from 'react-native';
import React, {useCallback, useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {AddFab} from '../../../../ui/atoms/AddFab';
import {Amount} from '../../../../ui/atoms/Amount';
import {Icon} from '../../../../ui/atoms/Icons';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {HeaderContainer} from '../../../../ui/molecules/HeaderContainer';
import {AccountHeadingList, type AccountHeading} from '../../../../ui/molecules/AccountHeadingList';
import {isListed} from '../../../../ui/molecules/AccountSections';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {useNetWorth} from '../../../../ui/hooks/useNetWorth';
import {usePricedReadings} from '../../../../ui/hooks/usePricedReadings';
import {useAccountRowActions} from '../../../../ui/hooks/useAccountRowActions';
import {formatBalance, headingOf, pricedSentence} from '../../../../ui/accountWords';
import {displayAccountName} from '../../../../i18n/displayNames';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {accountKindKey, isPricedType, sideOfType} from '../../../../domain/accounts';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {partsOf} from '../../../../domain/positions';
import {formatDate} from '../../../../domain/dates';
import type {AccountBalance} from '../../../../data/services/netWorthService';
import {gs} from '../../../../ui/globalStyles';

/** Thunk domains the Money tab loads from. */
const MONEY_DOMAINS = ['user'];

const unitsOf = (accounts: readonly AccountBalance[]): number[] => accounts.map(a => toMoneyUnits(a.balance));
const sumOf = (accounts: readonly AccountBalance[]): number =>
  fromMoneyUnits(unitsOf(accounts).reduce((sum, units) => sum + units, 0));

/**
 * The Money tab (Pro; board a-money): what is held, today. Held with its two
 * parts (thesis S5) and the day each priced account was last counted (S7),
 * the way into Net worth, then every held account under the owner's own
 * headings, each heading with its subtotal. Rows add up to their heading,
 * headings to Held. A closed account is listed while it still holds
 * something (isListed). Tap opens an account; swipe right edits it, left
 * deletes it (asks first). The plus adds a held account.
 */
export const MoneyScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const {worth, failed} = useNetWorth(true);
  const entriesSince = usePricedReadings(worth?.accounts);
  const actions = useAccountRowActions();
  const today = formatDate(undefined);
  const dayMonth = useCallback((day: string) => formatDisplayDate(day, 'dayMonth'), []);

  const held = useMemo(() => (worth?.accounts ?? []).filter(a => sideOfType(a.type) === 'held'), [worth]);
  const listed = useMemo(() => held.filter(isListed), [held]);
  const total = sumOf(held);
  const parts = partsOf(unitsOf(held));

  const partsLine =
    parts.below === 0
      ? t('accounts.nothingBelowZero')
      : parts.above === 0
        ? t('accounts.nothingAboveZero')
        : t('accounts.partsLine', {
            above: formatAmount(fromMoneyUnits(parts.above)),
            below: formatBalance(formatAmount, fromMoneyUnits(parts.below)),
          });
  const pricedLine = pricedSentence(
    listed
      .filter(a => isPricedType(a.type))
      .map(a => ({
        name: displayAccountName(a.name, t),
        anchorDate: a.anchorDate,
        entriesSince: entriesSince.get(a.accountId) ?? false,
      })),
    'short',
    t,
    dayMonth,
  );

  const subtitleOf = useCallback(
    (account: AccountBalance): string => {
      if (!account.active) {
        return t('accounts.closed');
      }
      if (account.anchorDate === null) {
        return t('accounts.neverChecked');
      }
      const date = dayMonth(account.anchorDate);
      if (!isPricedType(account.type)) {
        return t('accounts.checkedOn', {date});
      }
      return entriesSince.get(account.accountId)
        ? t('accounts.checkedEntriesSince', {date})
        : t('accounts.checkedNoEntriesSince', {date});
    },
    [t, dayMonth, entriesSince],
  );

  const headings = useMemo((): AccountHeading[] => {
    // One heading per word whatever its case ("Savings", "savings"), as on Debts and in the form: the first spelling shown.
    const byKey = new Map<string, {label: string; accounts: AccountBalance[]}>();
    for (const account of listed) {
      const label = headingOf(account, t);
      const key = accountKindKey(label);
      const group = byKey.get(key);
      if (group) {
        group.accounts.push(account);
      } else {
        byKey.set(key, {label, accounts: [account]});
      }
    }
    return [...byKey.values()].map(({label, accounts}) => {
      const subtotal = sumOf(accounts);
      return {
        key: label,
        label,
        subtotal: formatBalance(formatAmount, subtotal),
        subtotalColor: subtotal < 0 ? colors.accentRed : undefined,
        rows: accounts.map(account => {
          const name = displayAccountName(account.name, t);
          return {
            key: account.accountId,
            icon: account.icon,
            iconColor: account.color || undefined,
            title: name,
            subtitle: subtitleOf(account),
            amount: formatBalance(formatAmount, account.balance),
            amountColor: account.balance < 0 ? colors.accentRed : undefined,
            onPress: () => navigate('AccountScreen', {accountId: account.accountId}),
            onEdit: () => actions.edit(account),
            onDelete: () => logRejection(actions.remove(account)),
            editLabel: t('accounts.editTitle'),
            deleteLabel: t('common.delete'),
            testID: `account-${account.accountId}`,
          };
        }),
      };
    });
  }, [listed, t, formatAmount, colors, subtitleOf, actions]);

  const heldFigure = formatBalance(formatAmount, total);
  const netWorth = worth ? formatBalance(formatAmount, worth.total) : '';

  return (
    <PrimaryView colors={colors} useBottomPadding={false} useSidePadding={false}>
      <View style={[gs.px16, gs.mb15]}>
        <HeaderContainer headerText={t('money.title')} />
      </View>
      <View style={gs.px16}>
        <DataErrorBanner domains={MONEY_DOMAINS} failed={failed} />
      </View>
      <ScrollView contentContainerStyle={[gs.px16, gs.pb100]} showsVerticalScrollIndicator={false}>
        {worth ? (
          <>
            <View
              accessible
              accessibilityLabel={[t('accounts.heldToday', {date: dayMonth(today)}), heldFigure, partsLine, pricedLine]
                .filter(Boolean)
                .join(', ')}
              testID="money-held"
              style={[gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]}>
              <PrimaryText size={11} color={colors.secondaryText}>
                {t('accounts.heldToday', {date: dayMonth(today)})}
              </PrimaryText>
              <Amount size={20} weight="bold" color={total < 0 ? colors.accentRed : colors.primaryText}>
                {heldFigure}
              </Amount>
              <PrimaryText size={11} color={colors.secondaryText} style={gs.mt4}>
                {partsLine}
              </PrimaryText>
              {pricedLine ? (
                <PrimaryText size={11} color={colors.secondaryText}>
                  {pricedLine}
                </PrimaryText>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={() => navigate('NetWorthScreen')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('common.fieldValue', {field: t('accounts.netWorthTitle'), value: netWorth})}
              testID="net-worth-line"
              style={[
                gs.rowCenter,
                gs.rounded12,
                gs.px14,
                gs.mt6,
                gs.h45,
                gs.gap10,
                {backgroundColor: colors.containerColor},
              ]}>
              <PrimaryText size={13} weight="medium" style={gs.flex1}>
                {t('accounts.netWorthTitle')}
              </PrimaryText>
              <Amount size={14} weight="semibold" color={worth.total < 0 ? colors.accentRed : colors.primaryText}>
                {netWorth}
              </Amount>
              <Icon name="chevron-right" size={16} color={colors.secondaryText} />
            </TouchableOpacity>
            <AccountHeadingList headings={headings} />
          </>
        ) : null}
      </ScrollView>
      <AddFab
        kind="account"
        onPress={() => navigate('AccountFormScreen', {side: 'held'})}
        label={t('accounts.add')}
        colors={colors}
      />
    </PrimaryView>
  );
};
