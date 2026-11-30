import React, {useCallback, useMemo, useState} from 'react';
import {TouchableOpacity, View} from 'react-native';
import {FlashList} from '@shopify/flash-list';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Amount} from '../../../../ui/atoms/Amount';
import {Icon} from '../../../../ui/atoms/Icons';
import type {IconName} from '../../../../ui/atoms/IconRegistry';
import {AccountHeadingTitle} from '../../../../ui/molecules/AccountHeadingList';
import {AccountListRow} from '../../../../ui/molecules/AccountListRow';
import {useThemeColors, type ThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {balanceWordOf, formatBalance} from '../../../../ui/accountWords';
import {displayAccountName} from '../../../../i18n/displayNames';
import {
  formatCalendar,
  formatDisplayDate,
  formatMonthLabel,
  getMonthNames,
  getWeekdayShortNames,
} from '../../../../platform/dateFormat';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import type {HomeStackParamList} from '../../../../navigation/types';
import type {AccountEntry} from '../../../../data/services/netWorthService';
import {useAccountDetail, type AccountView, type ShownEntry} from '../../hooks/useAccountDetail';
import {AccountEntryRow} from '../../components/AccountEntryRow';
import {MoveTally} from '../../components/MoveTally';
import {FigureLine, FigureNote, FigureRule} from '../../components/FigureLines';
import {CHECK_LABEL, signedAmount} from '../../accountCopy';
import {classOf} from '../../../../domain/accounts';
import {isFormStartingCount} from '../../../../domain/positions';
import {formatDate, toDayKey} from '../../../../domain/dates';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {useCurrentPeriod} from '../../../../ui/hooks/useMonthStartDay';
import {gs} from '../../../../ui/globalStyles';

/** Rows shown before "Earlier … · N more". */
const FIRST_ROWS = 15;

const MS_PER_DAY = 86_400_000;
const utcOf = (day: string): number => Date.parse(`${day}T00:00:00Z`);

/** "Today", "Last Sunday" within the week; else "Thu, 12 Nov" (board a-account). */
const dayLabelOf = (day: string, today: string, t: TFunction): string => {
  const ago = Math.round((utcOf(today) - utcOf(day)) / MS_PER_DAY);
  if (ago >= 0 && ago < 7) {
    return formatCalendar(day);
  }
  return t('accounts.dayLabel', {
    weekday: getWeekdayShortNames()[new Date(utcOf(day)).getUTCDay()] ?? '',
    date: formatDisplayDate(day, 'dayMonth'),
  });
};

/** The period's name: "November" for a month from the 1st, its days otherwise. */
const monthNameOf = (period: {start: string; next: string}): string =>
  Number(period.start.slice(8, 10)) === 1
    ? (getMonthNames()[Number(period.start.slice(5, 7)) - 1] ?? formatMonthLabel(period))
    : formatMonthLabel(period);

const sumUnits = (values: readonly number[]): number =>
  fromMoneyUnits(values.reduce((sum, value) => sum + toMoneyUnits(value), 0));

/** One line of the entries list: a day's heading with what the day did, a row, or the title over older rows. */
type ListItem =
  | {type: 'day'; key: string; label: string; figure: string}
  | {type: 'row'; key: string; row: ShownEntry}
  | {type: 'title'; key: string; label: string};

/** Rows by day, newest first, each day headed by its label and what its rows did. */
const itemsOf = (
  rows: readonly ShownEntry[],
  labelOf: (day: string) => string,
  figureOf: (rows: readonly ShownEntry[]) => string,
): ListItem[] => {
  const groups: Array<{day: string; rows: ShownEntry[]}> = [];
  for (const row of rows) {
    const day = toDayKey(row.entry.date);
    const last = groups[groups.length - 1];
    if (last && last.day === day) {
      last.rows.push(row);
    } else {
      groups.push({day, rows: [row]});
    }
  }
  return groups.flatMap(({day, rows: dayRows}): ListItem[] => [
    {type: 'day', key: `day:${day}`, label: labelOf(day), figure: figureOf(dayRows)},
    ...dayRows.map(row => ({type: 'row' as const, key: `${row.entry.kind}:${row.entry.id}`, row})),
  ]);
};

const keyOf = (item: ListItem): string => item.key;
const typeOf = (item: ListItem): string => (item.type === 'row' ? `row:${item.row.entry.kind}` : item.type);

const Pill: React.FC<{label: string; icon: IconName; onPress: () => void; primary: boolean; colors: ThemeColors}> = ({
  label,
  icon,
  onPress,
  primary,
  colors,
}) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.7}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={[
      gs.rowCenter,
      gs.gap6,
      gs.px14,
      gs.h36,
      gs.rounded12,
      {backgroundColor: primary ? colors.primaryText : colors.iconContainer},
    ]}>
    <Icon name={icon} size={14} color={primary ? colors.buttonText : colors.primaryText} />
    <PrimaryText size={13} weight="semibold" color={primary ? colors.buttonText : colors.primaryText}>
      {label}
    </PrimaryText>
  </TouchableOpacity>
);

/** The line under the balance: the last count and what it found (thesis S7 for a priced account). */
const countLineOf = (view: AccountView, t: TFunction, format: (n: number) => string): string => {
  const last = view.lastCount;
  if (last === null) {
    return t('accounts.neverChecked');
  }
  const date = formatDisplayDate(last.date, 'dayMonth');
  if (view.priced) {
    return view.entriesSinceCount
      ? t('accounts.valueCheckedEntriesSince', {date})
      : t('accounts.valueCheckedNoEntriesSince', {date});
  }
  return last.gap === 0
    ? t('accounts.checkedMatched', {date})
    : t('accounts.checkedFound', {date, amount: signedAmount(format, last.gap)});
};

/**
 * One account, or one person read as an account (boards a-account, a-card,
 * a-priced, a-person; the lead's decision: a person's screen is the same
 * screen). The balance today with its word, the last count, Check balance
 * (Update value on a priced account; not on a person, whose counts zero does
 * not keep) and Move. Then the month so far as the account of its change
 * (thesis F7, S4), or since the start for a priced account with its Opening,
 * and the entries by day.
 */
export const AccountScreen = () => {
  const params = useRoute<RouteProp<HomeStackParamList, 'AccountScreen'>>().params;
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const {view, missing, accountId, debtorId, removeCheckpoint, canShowOlder, showOlder} = useAccountDetail(params);
  const period = useCurrentPeriod();
  const [showAll, setShowAll] = useState(false);
  const today = formatDate(undefined);

  const openEntry = useCallback(
    (entry: AccountEntry) => {
      switch (entry.kind) {
        case 'expense':
          navigate('UpdateTransactionScreen', {expenseId: entry.id});
          return;
        case 'refund':
          if (entry.expenseId) {
            navigate('RefundScreen', {expenseId: entry.expenseId, refundId: entry.id});
          }
          return;
        case 'income':
          navigate('UpdateIncomeScreen', {incomeId: entry.id});
          return;
        case 'transferIn':
        case 'transferOut':
          navigate('TransferScreen', {transferId: entry.id});
          return;
        case 'lent':
        case 'borrowed':
        case 'personIn':
        case 'personOut':
          navigate('UpdateDebtScreen', {debtId: entry.id});
          return;
        case 'checkpoint':
          // The starting count is the account form's own field: it is changed there, not deleted.
          if (isFormStartingCount(entry.id)) {
            if (accountId) {
              navigate('AccountFormScreen', {accountId});
            }
            return;
          }
          logRejection(removeCheckpoint(entry.id));
      }
    },
    [removeCheckpoint, accountId],
  );

  const shown = useMemo(
    () => (view ? (showAll ? view.entries : view.entries.slice(0, FIRST_ROWS)) : []),
    [view, showAll],
  );
  const items = useMemo((): ListItem[] => {
    if (!view) {
      return [];
    }
    const figureOf = (rows: readonly ShownEntry[]) => signedAmount(formatAmount, sumUnits(rows.map(row => row.effect)));
    const inPeriod = itemsOf(
      shown,
      day => (view.priced ? formatDisplayDate(day, 'date') : dayLabelOf(day, today, t)),
      figureOf,
    );
    if (view.older === null || view.older.length === 0) {
      return inPeriod;
    }
    // Before the period: every row still opens where it is edited (audit H4, thesis P7).
    return [
      ...inPeriod,
      {type: 'title', key: 'title:older', label: t('accounts.beforeMonth', {month: monthNameOf(period)})},
      ...itemsOf(view.older, day => formatDisplayDate(day, 'date'), figureOf),
    ];
  }, [view, shown, formatAmount, today, t, period]);

  const renderItem = useCallback(
    ({item}: {item: ListItem}) => {
      if (item.type === 'row') {
        return (
          <AccountEntryRow
            entry={item.row.entry}
            effect={item.row.effect}
            count={item.row.count}
            onPress={() => openEntry(item.row.entry)}
          />
        );
      }
      return <AccountHeadingTitle label={item.label} figure={item.type === 'day' ? item.figure : undefined} />;
    },
    [openEntry],
  );

  if (missing) {
    return (
      <PrimaryView colors={colors}>
        <View style={[gs.mb20, gs.mt20]}>
          <AppHeader onPress={goBack} colors={colors} text="" />
        </View>
        <PrimaryText size={14} color={colors.secondaryText}>
          {t('common.recordMissing')}
        </PrimaryText>
      </PrimaryView>
    );
  }
  if (!view) {
    return <PrimaryView colors={colors} />;
  }

  const name = displayAccountName(view.name, t);
  const word = balanceWordOf(view.side, view.balance);
  const date = formatDisplayDate(today, 'dayMonth');
  const heading =
    word === 'youOwe'
      ? t('accounts.youOweToday', {date})
      : word === 'owesYou'
        ? t('accounts.owesYouToday', {date})
        : t('accounts.balanceToday', {date});
  const figure = word === 'balance' ? formatBalance(formatAmount, view.balance) : formatAmount(Math.abs(view.balance));
  const figureColor =
    word === 'youOwe' || (word === 'balance' && view.balance < 0)
      ? colors.accentRed
      : word === 'owesYou'
        ? colors.accentGreen
        : colors.primaryText;
  const countLine = countLineOf(view, t, formatAmount);

  const check = () => {
    if (accountId) {
      navigate('ReconcileScreen', {accountId});
    }
  };
  // Move: from a held account; to an owed one (paying a card's bill, board a-paybill); to a person (lending, a-lend).
  const move = () => {
    if (debtorId) {
      navigate('TransferScreen', {toDebtorId: debtorId});
    } else if (accountId) {
      navigate('TransferScreen', view.side === 'held' ? {fromAccountId: accountId} : {toAccountId: accountId});
    }
  };
  const checkLabel = view.type ? t(CHECK_LABEL[classOf(view.type)]) : '';
  // Settle up: a person only (board a-settle). A card or a loan is paid with Move (a-card, a-paybill).
  const settleTarget = debtorId ? {debtorId} : undefined;

  const p = view.period;
  const moreCount = view.entries.length - shown.length;
  const opening = view.priced && p.opening !== 0;

  return (
    <PrimaryView colors={colors}>
      <View style={[gs.mb10, gs.mt20]}>
        <AppHeader onPress={goBack} colors={colors} text={name} />
      </View>
      <FlashList
        data={items}
        renderItem={renderItem}
        keyExtractor={keyOf}
        getItemType={typeOf}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={gs.pb20}
        ListHeaderComponent={
          <>
            <View
              style={[gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]}
              testID="account-balance">
              <View accessible accessibilityLabel={[heading, figure, countLine].join(', ')}>
                <PrimaryText size={11} color={colors.secondaryText}>
                  {heading}
                </PrimaryText>
                <Amount size={24} weight="bold" color={figureColor}>
                  {figure}
                </Amount>
                <PrimaryText size={11} color={colors.secondaryText}>
                  {countLine}
                </PrimaryText>
              </View>
              <View style={[gs.row, gs.gap8, gs.mt10]}>
                {accountId ? <Pill label={checkLabel} icon="check" onPress={check} primary colors={colors} /> : null}
                {view.active ? (
                  <Pill
                    label={t('money.move')}
                    icon="arrow-left-right"
                    onPress={move}
                    primary={false}
                    colors={colors}
                  />
                ) : null}
                {settleTarget && view.balance !== 0 ? (
                  <Pill
                    label={t('debtsTab.settleUp')}
                    icon="check"
                    onPress={() => navigate('SettleScreen', settleTarget)}
                    primary={false}
                    colors={colors}
                  />
                ) : null}
              </View>
            </View>
            {/* A card or loan tally of the free app: Pro offers to make it a full card or loan (approved A2). */}
            {debtorId ? <MoveTally debtorId={debtorId} /> : null}

            <AccountHeadingTitle
              label={view.priced ? t('accounts.sinceStart') : t('accounts.periodSoFar', {month: monthNameOf(period)})}
              figure={view.side === 'owed' ? t('accounts.belowZeroOwe') : undefined}
            />
            <View
              style={[gs.rounded12, gs.px14, gs.py12, {backgroundColor: colors.containerColor}]}
              testID="account-period">
              {view.priced ? (
                <>
                  <FigureLine label={t('accounts.opening')} figure={formatBalance(formatAmount, p.opening)} />
                  {p.received !== 0 ? (
                    <FigureLine
                      label={t('accounts.incomeLine')}
                      figure={signedAmount(formatAmount, p.received)}
                      color={colors.accentGreen}
                    />
                  ) : null}
                  {p.spent !== 0 ? (
                    <FigureLine label={t('accounts.spentWord')} figure={signedAmount(formatAmount, -p.spent)} />
                  ) : null}
                  <FigureLine label={t('accounts.movesLine')} figure={signedAmount(formatAmount, p.moves)} />
                  <FigureLine label={t('accounts.valueChange')} figure={signedAmount(formatAmount, p.revaluations)} />
                  <FigureRule colors={colors} />
                  <FigureLine label={t('accounts.balance')} figure={formatBalance(formatAmount, p.end)} bold />
                </>
              ) : (
                <>
                  <FigureLine
                    label={t('accounts.onDay', {date: formatDisplayDate(view.after ?? today, 'dayMonth')})}
                    figure={formatBalance(formatAmount, p.start)}
                  />
                  <FigureLine
                    label={t('accounts.incomeLine')}
                    figure={signedAmount(formatAmount, p.received)}
                    color={colors.accentGreen}
                  />
                  <FigureLine label={t('accounts.spentWord')} figure={signedAmount(formatAmount, -p.spent)} />
                  <FigureLine label={t('accounts.movesLine')} figure={signedAmount(formatAmount, p.moves)} />
                  <FigureLine label={t('accounts.unexplained')} figure={signedAmount(formatAmount, p.adjustments)} />
                  {p.grossAdjustments !== 0 ? (
                    <FigureNote
                      colors={colors}
                      text={t('accounts.grossLine', {amount: formatAmount(p.grossAdjustments)})}
                    />
                  ) : null}
                  <FigureRule colors={colors} />
                  <FigureLine
                    label={t('accounts.changeWord')}
                    figure={signedAmount(formatAmount, sumUnits([p.end, -p.start]))}
                    bold
                  />
                </>
              )}
            </View>

            {view.entries.length === 0 && !opening ? (
              <PrimaryText size={13} color={colors.secondaryText} style={gs.mt15}>
                {t('accounts.noEntries')}
              </PrimaryText>
            ) : null}
          </>
        }
        ListFooterComponent={
          <>
            {moreCount > 0 ? (
              <TouchableOpacity
                onPress={() => setShowAll(true)}
                accessibilityRole="button"
                style={[gs.rowCenter, gs.justifyEnd, gs.gap4, gs.minTouch, gs.mt4]}>
                <PrimaryText size={12} weight="medium">
                  {view.priced
                    ? t('accounts.earlierMore', {count: moreCount})
                    : t('accounts.earlierInMore', {month: monthNameOf(period), count: moreCount})}
                </PrimaryText>
                <Icon name="chevron-down" size={14} color={colors.primaryText} />
              </TouchableOpacity>
            ) : null}
            {moreCount === 0 && canShowOlder && view.older === null ? (
              <TouchableOpacity
                onPress={showOlder}
                accessibilityRole="button"
                style={[gs.rowCenter, gs.justifyEnd, gs.gap4, gs.minTouch, gs.mt4]}>
                <PrimaryText size={12} weight="medium">
                  {t('accounts.beforeMonth', {month: monthNameOf(period)})}
                </PrimaryText>
                <Icon name="chevron-down" size={14} color={colors.primaryText} />
              </TouchableOpacity>
            ) : null}
            {view.older !== null && view.older.length === 0 ? (
              <PrimaryText size={13} color={colors.secondaryText} style={gs.mt15}>
                {t('accounts.nothingBefore', {month: monthNameOf(period)})}
              </PrimaryText>
            ) : null}
            {opening ? (
              <>
                <AccountHeadingTitle label={t('accounts.atTheStart')} figure={signedAmount(formatAmount, p.opening)} />
                <AccountListRow
                  icon="flag"
                  iconColor={colors.secondaryText}
                  title={t('accounts.opening')}
                  subtitle={t('accounts.openingWhy')}
                  amount={formatBalance(formatAmount, p.opening)}
                  onPress={() => {
                    if (accountId) {
                      navigate('AccountFormScreen', {accountId});
                    }
                  }}
                />
              </>
            ) : null}
          </>
        }
      />
    </PrimaryView>
  );
};
