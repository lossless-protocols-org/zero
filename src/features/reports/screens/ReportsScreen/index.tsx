import React, {useCallback, useState, type ReactNode} from 'react';
import {ScrollView, StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {PeriodTitle} from '../../../../ui/molecules/PeriodTitle';
import {SummaryFigure} from '../../../../ui/molecules/SummaryFigure';
import {IconButton} from '../../../../ui/atoms/IconButton';
import {MonthCalendarHeatmap} from '../../components/MonthCalendarHeatmap';
import {CategoryDonut} from '../../components/CategoryDonut';
import {MoneyInStrip} from '../../components/MoneyInStrip';
import {useReports} from './useReports';
import {usePeriodArticulation} from '../../../../ui/hooks/usePeriodArticulation';
import {lastDayOf} from '../../../../domain/period';
import {useMonthPdf} from '../../hooks/useMonthPdf';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {useFormatSpend} from '../../../../ui/hooks/useFormatSpend';
import {amountPerDay} from '../../../../domain/money';
import {getCurrencyDecimals} from '../../../../platform/currencyLocale';
import {SheetManager} from 'react-native-actions-sheet';
import {Icon} from '../../../../ui/atoms/Icons';
import {SectionHeader} from '../../../../ui/molecules/SectionHeader';
import {BudgetMeter} from '../../../../ui/molecules/BudgetMeter';
import {gs, SPACE, TABS_GAP} from '../../../../ui/globalStyles';
import {ProSlot} from '../../../../ui/atoms/ProSlot';
import {SegmentedControl} from '../../../../ui/molecules/SegmentedControl';
import {useProFeature} from '../../../../ui/hooks/useProFeature';
import {navigate} from '../../../../platform/navigationUtils';
import {useBudgetScopes} from '../../../../ui/hooks/useBudgetScopes';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {useDataError} from '../../../../ui/hooks/useDataError';
import {logRejection} from '../../../../platform/errorLog';
import type {PeriodArticulation} from '../../../../data/services/netWorthService';
import {gapsAreNil} from '../../../../domain/positions';

/** The meter's bills link: the list of what is coming up. */
const openComingUp = () => navigate('RecurringScreen');

/** Whether a period moved net worth other than through Kept: then the card shows even with no money in. */
const hasGaps = (change: PeriodArticulation | null): boolean => change !== null && !gapsAreNil(change);

/** Thunk domains Reports loads from. */
const REPORTS_DOMAINS = ['expense', 'budget', 'user'];

interface ReportsScreenProps {
  /**
   * Pro: Trends' body, Reports' second tab (RP7). It is a Pro module, which only
   * ProStack may import (law L8), so HomeStack hands it over, and only with Pro.
   */
  trendsBody?: React.ComponentType<{renderHeader: (share: ReactNode) => ReactNode}>;
}

export const ReportsScreen: React.FC<ReportsScreenProps> = ({trendsBody: Trends}) => {
  // A failed load is not "no insights yet": the banner says so.
  const dataError = useDataError(REPORTS_DOMAINS);
  const {colors, month, totals, budget, chart, currency} = useReports();
  // Pro: the month's whole sum (thesis S4, S6). Null without Pro, and nothing is read.
  const change = usePeriodArticulation(month.period.start, lastDayOf(month.period));
  // Pro (P12): this month as a PDF, built from the rows on screen at the tap.
  const rangeOn = useProFeature('monthStart');
  const monthPdf = useMonthPdf({
    yearMonth: month.yearMonth,
    period: month.period,
    received: totals.received,
    // The meter's own figures, so the PDF's budget line is the screen's (bills held back included).
    budget: budget.status ?? null,
  });
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  // A month whose refunds outweigh its spending reads as money back, as Home's days do (F60, C18).
  const formatSpend = useFormatSpend();
  // Month and Trends are two bodies of this one screen under one bar (RP7); Trends only with Pro.
  const trendsOn = useProFeature('trends') && Trends !== undefined;
  const [view, setView] = useState<'month' | 'trends'>('month');
  const showing = trendsOn && view === 'trends' ? 'trends' : 'month';
  // One figure for the headline and the money-in card (RP1): with Pro both read the month's whole sum.
  const spent = change?.spent ?? totals.spent;
  // NEW-10: the money-in card is shown, and filled, from the same read as its figures.
  const received = change?.received ?? totals.received;

  // Overall first, then every active category: the sheet lets the user pick
  // which one they are budgeting (per-category budgets, three independent asks).
  const budgetScopes = useBudgetScopes(month.yearMonth);
  const {save: saveBudget, remove: removeBudget} = budget;
  const {select: selectMonth} = month;

  const openBudgetSheet = useCallback(
    (initialCategoryId = '') => {
      void SheetManager.show('budget-sheet', {
        payload: {
          currencySymbol: currency.symbol,
          currencyCode: currency.code,
          monthLabel: month.label,
          scopes: budgetScopes,
          initialCategoryId,
          onSave: (amount: number, everyMonth: boolean, categoryId?: string) =>
            logRejection(saveBudget(amount, everyMonth, categoryId)),
          onRemove: (isRecurring: boolean, categoryId?: string) => logRejection(removeBudget(isRecurring, categoryId)),
        },
      });
    },
    [currency.symbol, currency.code, month.label, budgetScopes, saveBudget, removeBudget],
  );

  const openMonthPicker = useCallback(() => {
    void SheetManager.show('month-year-picker-sheet', {
      payload: {
        selectedMonth: month.index,
        selectedYear: month.year,
        availableYears: month.availableYears,
        onSelect: (monthIdx: number, year: number) => {
          selectMonth(monthIdx, year);
        },
        // Pro: any two days is one more choice of period, so it lives with the others.
        ...(rangeOn ? {onCustomRange: () => navigate('RangeReportScreen')} : {}),
      },
    });
  }, [month.index, month.year, month.availableYears, selectMonth, rangeOn]);

  // Pinned: the bar and the Month/Trends switch, nothing else (RP2, P4-H10).
  const bar = (share: ReactNode) => (
    <>
      <AppBar variant="tab" title={t('reports.title')} actions={[share]} />
      {trendsOn ? (
        <SegmentedControl<'month' | 'trends'>
          semantics="tabs"
          options={[
            {key: 'month', label: t('reports.tabMonth')},
            {key: 'trends', label: t('reports.tabTrends')},
          ]}
          value={showing}
          onChange={setView}
        />
      ) : null}
    </>
  );

  if (showing === 'trends' && Trends) {
    return (
      <PrimaryView colors={colors} useBottomPadding={false}>
        <Trends renderHeader={bar} />
      </PrimaryView>
    );
  }

  // Pro (P12): this month as a PDF, the bar's one action (PD1). N164: a month with no spending
  // and no money in has nothing to share, so the button is disabled (and drawn so).
  const share = (
    <ProSlot feature="reports">
      <IconButton
        icon="share-2"
        onPress={() => logRejection(monthPdf.sharePdf())}
        disabled={chart.rows.length === 0 && totals.received === 0}
        busy={monthPdf.sharing}
        accessibilityLabel={t('reports.sharePdf')}
      />
    </ProSlot>
  );

  return (
    <PrimaryView colors={colors} useBottomPadding={false}>
      {bar(share)}
      <ScrollView testID="reports-scroll" showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <DataErrorBanner domains={REPORTS_DOMAINS} />
        {/* P4-H7: the month as Home and Trends name it, at 17; it scrolls with the rest (RP2). */}
        <PeriodTitle
          period={month.title}
          size="bar"
          onShift={month.shift}
          canGoForward={month.canGoForward}
          onOpenPicker={openMonthPicker}
          testID="reports-period"
        />
        {/* RP1, D-O: "Spent in <Month>", the figure, and the rate a day as its companion (thesis S3). */}
        {/* Owner walk 2026-12-12: the meter is the summary's slot, as on Home, so the figure, the bar and
            its today line keep Home's rhythm. The budget's own row, which edits it, follows the meter. */}
        <SummaryFigure
          label={t('reports.spentIn', {month: month.title.shown})}
          figure={formatSpend(spent).text}
          companion={t('reports.perDay', {
            // Divided in money units, half up at the currency's decimals (F90): a float divide printed 386.66.
            amount: formatSpend(amountPerDay(spent, month.daysSoFar, getCurrencyDecimals(currency.code))).text,
          })}
          testID="reports-summary">
          {budget.status ? (
            <>
              {/* The same meter as Home (approved A5; round two item 2): one budget, one look. */}
              <BudgetMeter status={budget.status} isCurrentMonth={month.isCurrent} onBillsPress={openComingUp} />
              <SectionHeader
                title={t('settings.budget')}
                trailing={formatAmount(budget.status.amount)}
                onPress={() => openBudgetSheet()}
                accessibilityLabel={t('reports.editBudget', {amount: formatAmount(budget.status.amount)})}
                testID="reports-edit-budget"
              />
            </>
          ) : (
            <TouchableOpacity
              onPress={() => openBudgetSheet()}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('reports.setBudget')}
              style={[
                gs.rowCenter,
                gs.gap6,
                gs.px12,
                // 48 to touch (a 10 padding around a meta line was 38).
                gs.minH48,
                gs.rounded8,
                gs.mt6,
                {backgroundColor: colors.secondaryAccent},
              ]}>
              <Icon name="target" size={14} color={colors.secondaryText} />
              <PrimaryText token="meta" color={colors.secondaryText}>
                {t('reports.setBudget')}
              </PrimaryText>
            </TouchableOpacity>
          )}
        </SummaryFigure>

        {/* Pro (P11, P12): trends, a custom range and this month as a PDF. Nothing is drawn without Pro. */}
        {/* Money in: only when the month has income or refunds. Donut and heatmap stay spending. */}
        {received > 0 || totals.refunded > 0 || hasGaps(change) ? (
          <MoneyInStrip
            colors={colors}
            // With Pro, one read gives every figure of the card, so its lines always add up.
            received={received}
            spent={spent}
            refunded={totals.refunded}
            gaps={change}
          />
        ) : null}
        {chart.rows.length === 0 ? (
          dataError ? null : (
            <EmptyState colors={colors} type={'Insights'} style={gs.mt20} />
          )
        ) : (
          <>
            <MonthCalendarHeatmap
              transactions={chart.rows}
              period={month.period}
              dayNames={chart.dayNames}
              weekStart={chart.weekStart}
            />
            <View style={[gs.mt20, gs.mb20]}>
              <CategoryDonut
                transactions={chart.rows}
                categoryBudgets={budget.byCategory}
                yearMonth={month.yearMonth}
              />
            </View>
          </>
        )}
      </ScrollView>
    </PrimaryView>
  );
};

const styles = StyleSheet.create({
  // TABS_GAP: the content starts the one gap under the Month/Trends row, as Trends' does.
  scroll: {paddingTop: TABS_GAP, paddingBottom: SPACE.xl},
});
