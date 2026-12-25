import {formatBalance} from '../../../../ui/accountWords';
import React, {useCallback, useMemo} from 'react';
import {AddFab} from '../../../../ui/atoms/AddFab';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {navigate} from '../../../../platform/navigationUtils';
import {TransactionList} from '../../components/TransactionList';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {ProEntryButton} from '../../../../ui/molecules/ProEntryButton';
import {PeriodTitle} from '../../../../ui/molecules/PeriodTitle';
import {SummaryFigure} from '../../../../ui/molecules/SummaryFigure';
import {useHome} from './useHome';
import {useSwipeTutorial} from '../../../../ui/hooks/useSwipeTutorial';
import {SwipeTutorialTooltip} from '../../../../ui/atoms/SwipeTutorialTooltip';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {SheetManager} from 'react-native-actions-sheet';
import {BudgetMeter} from '../../../../ui/molecules/BudgetMeter';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {AutoBackupBanner} from '../../../../ui/atoms/AutoBackupBanner';
import {useDataError} from '../../../../ui/hooks/useDataError';
import {gs} from '../../../../ui/globalStyles';
import {keptOf} from '../../../../domain/periodMath';
import {gapsAreNil} from '../../../../domain/positions';
import {markTimeToInteractive} from '../../../../platform/startupMarker';
import {monthTitleOf} from '../../../../ui/hooks/useMonthView';
import {logRejection} from '../../../../platform/errorLog';
import {useDialog} from '../../../../ui/context/DialogContext';
import {useCopyLastMonthIncome} from '../../hooks/useCopyLastMonthIncome';
import {Row} from '../../../../ui/molecules/Row';
import {useFabScroll} from '../../../../ui/hooks/useFabScroll';
import {isIsoDay} from '../../../../domain/dates';

/** The budget card's bills link: the list of what is coming up. */
const openComingUp = () => navigate('RecurringScreen');

/** A Value change or Check gap total: "+₹289", "−₹150", "₹0". */
const signedOf = (format: (amount: number) => string, amount: number): string =>
  amount > 0 ? `+${format(amount)}` : amount < 0 ? `−${format(-amount)}` : format(0);

/** A day header opens that day (C25), as the Reports calendar does; a header of another sort names no day. */
const openDay = (date: string) => {
  if (isIsoDay(date)) {
    navigate('EverydayTransactionScreen', {isDate: date});
  }
};

/** A failing automatic backup's line (M8) opens the backup's own screen. */
const openAutoBackup = () => navigate('AutoBackupScreen');

/** Thunk domains Home loads from; a failure in any of them shows the banner. */
const HOME_DOMAINS = ['expense', 'budget', 'user', 'currency', 'category'];

/**
 * The list's end clears the add button (F97): its 56 dp, its 15 dp offset and a row's breathing
 * room. A footer item, not the content padding, so the list's own layout counts it on both platforms.
 */
/** Home's own bar action: a fixed list, so the bar never sees a new array (AppBar `actions`). */
const PRO_ENTRY = [<ProEntryButton key="pro" />] as const;

const fabClearance = <View testID="home-fab-clearance" style={gs.h100} />;

export const HomeScreen = () => {
  // X17: the add button fades out of the way while the list scrolls down.
  const fabScroll = useFabScroll();
  const {colors, userName, refresh, month, totals, budget, gaps, comingUp, list} = useHome();
  const {t} = useTranslation();
  // Only the name the person gave: none (blank, or the stored placeholder) means no greeting.
  const greeting = userName ? t('home.greeting', {name: userName}) : '';
  const formatAmount = useFormatAmount();
  const {showAlert} = useDialog();
  // "Same as last month? Copy": money in is entered on Home now (round three, the thesis).
  const copyIncome = useCopyLastMonthIncome(month.yearMonth);
  // Named as its title would name it: "November" this year, "Dec 2025" another (F45).
  const copyFrom = copyIncome.from ? monthTitleOf(copyIncome.from).shown : null;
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

  // Money in and Kept (D-D keeps them): only once the month has money in, so spending stays the headline (R4).
  const keptLine =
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
      : undefined;
  // Pro (thesis S4, S6): the month's Value change and Check gap, only when one of them is not zero
  // (D-D; H11), money in or not: the owner's D-D ruling wins over P5-H2's money-in condition. Same
  // gapsAreNil as Reports. A sentence, so PrimaryText, never Amount (P4-C10).
  const gapLine =
    gaps && !gapsAreNil(gaps)
      ? gaps.grossAdjustments > 0
        ? t('home.gapLineCheckGross', {
            value: signedOf(formatAmount, gaps.revaluations),
            gap: signedOf(formatAmount, gaps.adjustments),
            gross: formatAmount(gaps.grossAdjustments),
          })
        : t('home.gapLineCheck', {
            value: signedOf(formatAmount, gaps.revaluations),
            gap: signedOf(formatAmount, gaps.adjustments),
          })
      : '';

  const listHeader = useMemo(
    () => (
      <View style={gs.mx16}>
        {/* Owner walk 2026-12-12: "Hello, <name>" is back, a quiet line over the month's figure. The
            month stays the title (D-E), so the two never share the bar; the line wraps at large text. */}
        {greeting ? (
          <View testID="home-greeting">
            <PrimaryText token="body" weight="medium" color={colors.secondaryText}>
              {greeting}
            </PrimaryText>
          </View>
        ) : null}
        <DataErrorBanner domains={HOME_DOMAINS} />
        <AutoBackupBanner onPress={openAutoBackup} />
        {/* The month's one figure (P4-H1, P5-H1, H4): no card, so no green block in either theme (D-C, H8). */}
        <SummaryFigure label={t('home.spent')} figure={formatBalance(formatAmount, totals.spent)} companion={keptLine}>
          {gapLine ? (
            <View testID="home-gap-line">
              <PrimaryText token="meta" color={colors.secondaryText}>
                {gapLine}
              </PrimaryText>
            </View>
          ) : null}
          {budget ? <BudgetMeter status={budget} isCurrentMonth={month.isCurrent} onBillsPress={openComingUp} /> : null}
        </SummaryFigure>
        {copyFrom ? (
          <TouchableOpacity
            onPress={handleCopy}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t('money.copyFromMonth', {month: copyFrom})}
            testID="home-copy-income"
            // At large text the chip wraps inside the screen rather than growing past it (F92).
            style={[
              gs.rowCenter,
              gs.wrap,
              gs.selfStart,
              styles.chip,
              gs.gap6,
              gs.px14,
              gs.py10,
              gs.mt10,
              gs.minTouch,
              gs.roundedFull,
              {backgroundColor: colors.secondaryAccent},
            ]}>
            <PrimaryText token="meta" color={colors.primaryText} style={gs.flexShrink}>
              {t('money.sameAsLastMonth', {month: copyFrom})}
            </PrimaryText>
            <PrimaryText token="meta" weight="semibold" color={colors.positive}>
              {t('money.copyLastMonth')}
            </PrimaryText>
          </TouchableOpacity>
        ) : null}
        {/* Owner walk 2026-12-12: no list of plans on Home. One light way into Coming up: the meter's
            "Bills due" link when it shows, else this one compact row (it stays while there is any rule,
            even with nothing due before month end: Coming up is where a rule is resumed, REC-4). */}
        {(comingUp.count > 0 || comingUp.hasRules) && !(budget && budget.billsStillDue > 0) ? (
          <View style={gs.mt16}>
            <Row
              container="card"
              appearance="planned"
              icon="repeat"
              title={t('home.comingUpHeading')}
              value={comingUp.total > 0 ? formatAmount(comingUp.total) : undefined}
              onPress={openComingUp}
              // Spoken as drawn: with nothing due there is no amount, so none is read out (B147).
              accessibilityLabel={
                comingUp.total > 0
                  ? t('home.comingUpButton', {amount: formatAmount(comingUp.total)})
                  : t('home.comingUpHeading')
              }
              accessibilityHint={t('home.comingUpHint')}
              testID="home-coming-up"
            />
          </View>
        ) : null}
      </View>
    ),
    [
      comingUp,
      greeting,
      gapLine,
      keptLine,
      month.isCurrent,
      totals.spent,
      budget,
      colors,
      formatAmount,
      t,
      copyFrom,
      handleCopy,
    ],
  );

  // A failed load is not "no transactions yet": the banner above says so.
  const dataError = useDataError(HOME_DOMAINS);
  // H12: the current month says how to start; a past month says it had nothing, by name.
  const listEmpty = useMemo(
    () =>
      dataError ? undefined : (
        <View style={gs.px16}>
          <EmptyState
            colors={colors}
            type={'Transactions'}
            message={month.isCurrent ? t('home.emptyMonth') : t('home.emptyPastMonth', {month: month.title.shown})}
          />
        </View>
      ),
    [colors, dataError, month.isCurrent, month.title.shown, t],
  );

  return (
    <>
      <PrimaryView colors={colors} useBottomPadding={false} useSidePadding={false}>
        {/* D-E: the month is the title, "‹ December ▾ ›" at 24; no avatar. The greeting is the list's first line. */}
        <View style={gs.px16}>
          <AppBar
            variant="tab"
            title={
              <PeriodTitle
                period={month.title}
                size="screen"
                onShift={month.shift}
                canGoForward={month.canGoForward}
                onOpenPicker={openMonthPicker}
                testID="home-period"
              />
            }
            // The quiet way to zero Pro: drawn only for someone who could start it (ProEntryButton).
            actions={PRO_ENTRY}
          />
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
          ListFooterComponent={fabClearance}
          tutorialSwipeRef={tutorialRef}
          onScroll={fabScroll.onScroll}
          onRowsCommitted={markTimeToInteractive}
          sortable
          onDayPress={openDay}
        />
      </PrimaryView>
      <AddFab
        kind="expense"
        onPress={() => navigate('AddTransactionsScreen')}
        label={t('home.addTransaction')}
        colors={colors}
        scrolledAway={fabScroll.fabAway}
      />
    </>
  );
};

const styles = StyleSheet.create({
  chip: {maxWidth: '100%'},
});
