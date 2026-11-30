import React, {useCallback, useMemo} from 'react';
import {AddFab} from '../../../../ui/atoms/AddFab';
import {StyleSheet, TouchableOpacity, View, type AccessibilityActionEvent} from 'react-native';
import {useTranslation} from 'react-i18next';
import {MonthNavigator} from '../../../../ui/atoms/MonthNavigator';
import {navigate} from '../../../../platform/navigationUtils';
import {TransactionList} from '../../components/TransactionList';
import {HeaderContainer} from '../../../../ui/molecules/HeaderContainer';
import {useHome} from './useHome';
import {useSwipeTutorial} from '../../../../ui/hooks/useSwipeTutorial';
import {SwipeTutorialTooltip} from '../../../../ui/atoms/SwipeTutorialTooltip';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Amount} from '../../../../ui/atoms/Amount';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {SheetManager} from 'react-native-actions-sheet';
import {BudgetMeter} from '../../../../ui/molecules/BudgetMeter';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {AutoBackupBanner} from '../../../../ui/atoms/AutoBackupBanner';
import {useDataError} from '../../../../ui/hooks/useDataError';
import {gs} from '../../../../ui/globalStyles';
import {keptOf} from '../../../../domain/periodMath';
import {markTimeToInteractive} from '../../../../platform/startupMarker';
import {formatMonthLabel} from '../../../../platform/dateFormat';
import {logRejection} from '../../../../platform/errorLog';
import {useDialog} from '../../../../ui/context/DialogContext';
import {useCopyLastMonthIncome} from '../../hooks/useCopyLastMonthIncome';
import {ComingUpRow} from '../../../../ui/molecules/ComingUpRow';

/** The budget card's bills link: the list of what is coming up. */
const openComingUp = () => navigate('RecurringScreen');

/** A Value change or Unexplained total: "+₹289", "−₹150", "₹0". */
const signedOf = (format: (amount: number) => string, amount: number): string =>
  amount > 0 ? `+${format(amount)}` : amount < 0 ? `−${format(-amount)}` : format(0);

/** A failing automatic backup's line (M8) opens the backup's own screen. */
const openAutoBackup = () => navigate('AutoBackupScreen');

/** Thunk domains Home loads from; a failure in any of them shows the banner. */
const HOME_DOMAINS = ['expense', 'budget', 'user', 'currency', 'category'];

export const HomeScreen = () => {
  const {colors, userName, refresh, month, totals, budget, gaps, comingUp, list} = useHome();
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  const {showAlert} = useDialog();
  // "Same as last month? Copy": money in is entered on Home now (round three, the thesis).
  const copyIncome = useCopyLastMonthIncome(month.yearMonth);
  const copyFrom = copyIncome.from ? formatMonthLabel(copyIncome.from, 'monthYear') : null;
  const handleCopy = useCallback(() => {
    logRejection(
      copyIncome.copy().then(async ok => {
        if (!ok) {
          await showAlert({type: 'error', message: t('money.copyFailed')});
        }
      }),
    );
  }, [copyIncome, showAlert, t]);
  const {shouldShowTutorial, tutorialRef, dismissTutorial} = useSwipeTutorial({
    screen: 'home',
    itemCount: list.transactions.length,
  });

  const openMonthPicker = useCallback(() => {
    void SheetManager.show('month-year-picker-sheet', {
      payload: {
        selectedMonth: month.index,
        selectedYear: month.year,
        availableYears: month.availableYears,
        onSelect: month.select,
      },
    });
  }, [month.index, month.year, month.availableYears, month.select]);

  // Pro (board a-home, thesis S4 and S6): beside Kept, the month's Value change and Unexplained.
  const gapLine = gaps
    ? gaps.grossAdjustments > 0
      ? t('home.gapLineGross', {
          value: signedOf(formatAmount, gaps.revaluations),
          unexplained: signedOf(formatAmount, gaps.adjustments),
          gross: formatAmount(gaps.grossAdjustments),
        })
      : t('home.gapLine', {
          value: signedOf(formatAmount, gaps.revaluations),
          unexplained: signedOf(formatAmount, gaps.adjustments),
        })
    : '';

  // The card's facts as a screen reader lists them: month, spent, entries, today, money in.
  const cardLabel = [
    month.label,
    formatAmount(totals.spent),
    t('home.transactionCount', {count: totals.count}),
    totals.today > 0 ? t('home.todayAmount', {amount: formatAmount(totals.today)}) : '',
    totals.received > 0
      ? keptOf(totals.received, totals.spent) >= 0
        ? t('money.receivedLine', {
            received: formatAmount(totals.received),
            kept: formatAmount(keptOf(totals.received, totals.spent)),
          })
        : t('money.overReceivedLine', {
            received: formatAmount(totals.received),
            over: formatAmount(keptOf(totals.spent, totals.received)),
          })
      : '',
    gapLine,
  ]
    .filter(Boolean)
    .join(', ');
  const cardActions = useMemo(
    () => [
      {name: 'previous', label: t('home.previousMonth')},
      ...(month.canGoForward ? [{name: 'next', label: t('home.nextMonth')}] : []),
    ],
    [month.canGoForward, t],
  );
  const onCardAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === 'previous') {
        month.shift(-1);
      } else if (event.nativeEvent.actionName === 'next' && month.canGoForward) {
        month.shift(1);
      }
    },
    [month],
  );

  const listHeader = useMemo(
    () => (
      <View style={gs.mx16}>
        <DataErrorBanner domains={HOME_DOMAINS} />
        <AutoBackupBanner onPress={openAutoBackup} />
        <TouchableOpacity
          onPress={openMonthPicker}
          activeOpacity={0.7}
          accessibilityRole="button"
          // One element for a screen reader, so it says the whole card: VoiceOver and
          // TalkBack read only the label of an accessible card, never the texts and
          // chevrons inside it. It was "November 2026" alone: no figure, and no way to
          // step the month (found on the iPhone, 2026-11-09). The chevrons are its actions.
          accessibilityLabel={cardLabel}
          accessibilityHint={t('sheets.selectMonthYear')}
          accessibilityActions={cardActions}
          onAccessibilityAction={onCardAction}
          style={[gs.px14, gs.py12, gs.rounded12, {backgroundColor: colors.accentGreen}]}>
          <View style={gs.rowBetweenCenter}>
            {/* The whole card opens the picker; the chevrons step one month. */}
            <MonthNavigator label={month.label} canGoForward={month.canGoForward} onShift={month.shift} />
            <Amount size={20} weight="bold" color={colors.buttonText}>
              {formatAmount(totals.spent)}
            </Amount>
          </View>
          <View style={[gs.rowCenter, gs.gap8, gs.mt4]}>
            <PrimaryText size={11} color={colors.buttonText} variant="number" style={styles.cardLine}>
              {t('home.transactionCount', {count: totals.count})}
            </PrimaryText>
            {totals.today > 0 ? (
              <>
                <PrimaryText size={11} color={colors.buttonText} style={styles.cardLine}>
                  ·
                </PrimaryText>
                <Amount size={11} weight="medium" color={colors.buttonText} style={styles.cardLine}>
                  {t('home.todayAmount', {amount: formatAmount(totals.today)})}
                </Amount>
              </>
            ) : null}
          </View>
          {/* Only once the month has money in: spending stays the headline (R4, never a balance). */}
          {totals.received > 0 ? (
            <Amount weight="medium" size={11} color={colors.buttonText} style={[gs.mt4, styles.cardLine]}>
              {keptOf(totals.received, totals.spent) >= 0
                ? t('money.receivedLine', {
                    received: formatAmount(totals.received),
                    kept: formatAmount(keptOf(totals.received, totals.spent)),
                  })
                : t('money.overReceivedLine', {
                    received: formatAmount(totals.received),
                    over: formatAmount(keptOf(totals.spent, totals.received)),
                  })}
            </Amount>
          ) : null}
          {gapLine ? (
            <Amount weight="medium" size={11} color={colors.buttonText} style={[gs.mt4, styles.cardLine]}>
              {gapLine}
            </Amount>
          ) : null}
        </TouchableOpacity>

        {budget ? <BudgetMeter status={budget} isCurrentMonth={month.isCurrent} onBillsPress={openComingUp} /> : null}
        {copyFrom ? (
          <TouchableOpacity
            onPress={handleCopy}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t('money.copyFromMonth', {month: copyFrom})}
            testID="home-copy-income"
            style={[
              gs.rowCenter,
              gs.selfStart,
              gs.gap6,
              gs.px14,
              gs.py10,
              gs.mt10,
              gs.minTouch,
              gs.roundedFull,
              {backgroundColor: colors.secondaryAccent},
            ]}>
            <PrimaryText size={13} color={colors.primaryText}>
              {t('money.sameAsLastMonth', {month: copyFrom})}
            </PrimaryText>
            <PrimaryText size={13} weight="semibold" color={colors.accentGreen}>
              {t('money.copyLastMonth')}
            </PrimaryText>
          </TouchableOpacity>
        ) : null}
        {comingUp.rows.length > 0 || comingUp.hasRules ? (
          <>
            {/* The heading opens Coming up: with nothing due before month end it is the only way in (REC-4). */}
            <TouchableOpacity
              onPress={openComingUp}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('home.comingUpButton', {amount: formatAmount(comingUp.total)})}
              testID="home-coming-up"
              // A gap, and a label that wraps: at the largest text size the amount touched it (IOS-7).
              style={[gs.rowBetween, gs.gap8, gs.minTouch, gs.itemsCenter, styles.comingUpHeading]}>
              <PrimaryText size={12} weight="semibold" color={colors.secondaryText} style={gs.flexShrink}>
                {t('home.comingUpHeading')}
              </PrimaryText>
              <Amount size={12} weight="semibold">
                {formatAmount(comingUp.total)}
              </Amount>
            </TouchableOpacity>
            {comingUp.rows.map(row => (
              <ComingUpRow
                key={`${row.due.ruleId}:${row.due.index}`}
                title={row.due.title}
                detail={[row.category?.name, row.when, row.account].filter(Boolean).join(' · ')}
                amount={row.due.amount === null ? t('recurring.variesShort') : formatAmount(row.due.amount)}
                icon={row.category?.icon ?? ''}
                iconColor={row.category?.color ?? ''}
                onPress={() => navigate('RuleFormScreen', {ruleId: row.due.ruleId})}
                onPaid={row.actionable ? () => logRejection(comingUp.paid(row)) : undefined}
                onSkip={row.actionable ? () => logRejection(comingUp.skip(row)) : undefined}
              />
            ))}
          </>
        ) : null}
      </View>
    ),
    [
      comingUp,
      gapLine,
      month,
      totals,
      budget,
      colors,
      openMonthPicker,
      formatAmount,
      t,
      cardLabel,
      cardActions,
      onCardAction,
      copyFrom,
      handleCopy,
    ],
  );

  // A failed load is not "no transactions yet": the banner above says so.
  const dataError = useDataError(HOME_DOMAINS);
  const listEmpty = useMemo(
    () =>
      dataError ? undefined : (
        <View style={gs.px16}>
          <EmptyState colors={colors} type={'Transactions'} />
        </View>
      ),
    [colors, dataError],
  );

  return (
    <>
      <PrimaryView colors={colors} useBottomPadding={false} useSidePadding={false}>
        <View style={[gs.px16, gs.mb15]}>
          <HeaderContainer headerText={t('home.greeting', {name: userName})} />
        </View>
        {shouldShowTutorial && <SwipeTutorialTooltip onDismiss={dismissTutorial} />}
        <TransactionList
          allExpenses={list.transactions}
          refunds={list.refunds}
          refundedByExpense={list.refundedByExpense}
          accountNames={list.accountNames}
          incomes={list.incomes}
          edgeToEdge
          targetMonth={month.yearMonth}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={listEmpty}
          refreshing={refresh.refreshing}
          onRefresh={refresh.onRefresh}
          contentContainerStyle={gs.pb100}
          tutorialSwipeRef={tutorialRef}
          onRowsCommitted={markTimeToInteractive}
          sortable
        />
      </PrimaryView>
      <AddFab
        kind="expense"
        onPress={() => navigate('AddTransactionsScreen')}
        label={t('home.addTransaction')}
        colors={colors}
      />
    </>
  );
};

const styles = StyleSheet.create({
  cardLine: {opacity: 0.95},
  // A 44 pt touch target: its own height stands in for the old 16 above and 8 below.
  comingUpHeading: {marginTop: 4},
});
