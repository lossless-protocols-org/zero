import React, {useCallback, useState} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {IconButton} from '../../../../ui/atoms/IconButton';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Amount} from '../../../../ui/atoms/Amount';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {usePreference} from '../../../../ui/hooks/usePreference';
import {isIsoDay, toDayKey} from '../../../../domain/dates';
import type {IsoDay} from '../../../../domain/types';
import {displayCategoryName} from '../../../../i18n/displayNames';
import {formatDisplayDate, getWeekdayShortNames} from '../../../../platform/dateFormat';
import {rotateWeekdays, weekStartPreference} from '../../../../platform/weekStart';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {gs} from '../../../../ui/globalStyles';
import {MonthCalendarHeatmap} from '../../components/MonthCalendarHeatmap';
import {CategoryDonut} from '../../components/CategoryDonut';
import {MoneyInStrip} from '../../components/MoneyInStrip';
import {useRangeReport} from '../../hooks/useRangeReport';
import {useReportWords} from '../../hooks/useReportWords';
import {useSharePdf} from '../../hooks/useSharePdf';
import {spendingReportDoc} from '../../reportDocs';
import {usePeriodArticulation} from '../../../../ui/hooks/usePeriodArticulation';
import {navigate} from '../../../../platform/navigationUtils';
import {useLargeText} from '../../../../ui/hooks/useLargeText';
import {useFormatSpend} from '../../../../ui/hooks/useFormatSpend';
import {useAppSelector} from '../../../../store/hooks';
import {selectCurrencyCode} from '../../../../store/slices/currencyDataSlice';
import {amountPerDay} from '../../../../domain/money';
import {getCurrencyDecimals} from '../../../../platform/currencyLocale';
import {gapsAreNil} from '../../../../domain/positions';

/** Past this many days the calendar would be taller than the rest of the screen: the figures and the donut carry it. */
const HEATMAP_MAX_DAYS = 62;

/**
 * Reports for any two days (3.0 Pro, plan P11): pick From and To, and the
 * screen shows what Reports shows for a month, by the same rules: the total
 * and daily average, money in and kept (with Pro's whole sum, thesis S4,
 * S6), the calendar and where it went. A range has no budget (budgets are a
 * month's). A category opens its rows for the same days.
 */
export const RangeReportScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  // Refunds above spending read as money back, never "-₹50" (F60, C18).
  const formatSpend = useFormatSpend();
  const currencyCode = useAppSelector(selectCurrencyCode);
  // F79 (A-040): side by side at large text, each date lost its year off the field's edge.
  const largeText = useLargeText();
  const range = useRangeReport();
  // The range's whole sum: one read for every figure of the card, so its lines add up.
  const change = usePeriodArticulation(range.from, range.to);
  const {from, to} = range;
  const openCategory = useCallback(
    (categoryId: string) => navigate('CategoryTransactionScreen', {categoryId, range: {from, to}}),
    [from, to],
  );
  const {words, format} = useReportWords();
  const pdf = useSharePdf();
  const weekStart = usePreference(weekStartPreference);
  const [showFrom, setShowFrom] = useState(false);
  const [showTo, setShowTo] = useState(false);
  const todayDate = new Date();

  const pick = (apply: (day: IsoDay) => void) => (value: string) => {
    const day = toDayKey(value);
    if (isIsoDay(day)) {
      apply(day);
    }
  };
  const label = t('reports.rangeLabel', {
    from: formatDisplayDate(range.from, 'date'),
    to: formatDisplayDate(range.to, 'date'),
  });

  const sharePdf = useCallback(
    () =>
      pdf.share(
        () =>
          spendingReportDoc(
            {
              periodLabel: label,
              days: range.days,
              expenses: range.expenses,
              refunds: range.refunds,
              received: range.totals.received,
              budget: null,
              categoryName: name => displayCategoryName(name, t),
            },
            words,
            // Two rows a year apart must not both read "5 Dec".
            range.from.slice(0, 4) === range.to.slice(0, 4)
              ? format
              : {...format, day: (date: string) => formatDisplayDate(date, 'date')},
          ),
        `zero ${range.from} ${range.to}`,
      ),
    [pdf, label, range, words, format, t],
  );

  const tile = (field: string, value: string) => (
    <View
      accessible
      accessibilityLabel={t('common.fieldValue', {field, value})}
      style={[gs.flex1, gs.px12, gs.py10, gs.rounded8, {backgroundColor: colors.secondaryAccent}]}>
      <PrimaryText token="meta" color={colors.secondaryText} numberOfLines={1} adjustsFontSizeToFit>
        {field}
      </PrimaryText>
      <Amount token="body" weight="semibold">
        {value}
      </Amount>
    </View>
  );

  return (
    <PrimaryView colors={colors}>
      {/* PD1: share is the bar's one action, as on Reports and Trends, not a button at the page's foot. */}
      <AppBar
        variant="pushed"
        title={t('reports.rangeTitle')}
        onBack={goBack}
        // No ProSlot (X24): a Pro screen, and Pro's capabilities are all or nothing (capsOf).
        trailing={
          <IconButton
            icon="share-2"
            onPress={() => logRejection(sharePdf())}
            disabled={!range.ready}
            busy={pdf.sharing}
            accessibilityLabel={t('reports.sharePdf')}
          />
        }
      />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={gs.pb80}>
        <View testID="range-dates" style={[largeText ? undefined : gs.row, gs.gap8]}>
          <View style={largeText ? undefined : gs.flex1}>
            <DatePicker
              label={t('reports.rangeFrom')}
              createdAt={`${range.from}T09:00:00`}
              setCreatedAt={pick(range.pickFrom)}
              showDatePicker={showFrom}
              setShowDatePicker={setShowFrom}
              maxDate={todayDate}
              flush
            />
          </View>
          <View style={largeText ? undefined : gs.flex1}>
            <DatePicker
              label={t('reports.rangeTo')}
              createdAt={`${range.to}T09:00:00`}
              setCreatedAt={pick(range.pickTo)}
              showDatePicker={showTo}
              setShowDatePicker={setShowTo}
              maxDate={todayDate}
              flush
            />
          </View>
        </View>
        <PrimaryText token="meta" color={colors.secondaryText} style={styles.days}>
          {t('reports.rangeDays', {count: range.days})}
        </PrimaryText>

        {range.failed ? (
          <PrimaryText token="meta" color={colors.error} accessibilityLiveRegion="polite">
            {t('trends.loadFailed')}
          </PrimaryText>
        ) : range.ready ? (
          <>
            <View style={[gs.row, gs.gap6]}>
              {tile(t('reports.total'), formatSpend(range.totals.spent).text)}
              {tile(
                t('reports.avgPerDay'),
                // In money units, half up at the currency's decimals (F90): a float divide rounded 386.665 down.
                formatSpend(amountPerDay(range.totals.spent, range.days, getCurrencyDecimals(currencyCode))).text,
              )}
            </View>

            {/* F64 (A-024, I-047): only with money in or a gap to say; refunds have their own line below. */}
            {(change?.received ?? range.totals.received) > 0 || (change !== null && !gapsAreNil(change)) ? (
              <View style={gs.mt10}>
                <MoneyInStrip
                  colors={colors}
                  received={change?.received ?? range.totals.received}
                  spent={change?.spent ?? range.totals.spent}
                  refunded={0}
                  gaps={change}
                />
              </View>
            ) : null}
            {range.totals.refunded > 0 ? (
              <Amount weight="medium" token="meta" color={colors.secondaryText} style={gs.mb10}>
                {t('reports.rangeBack', {amount: formatAmount(range.totals.refunded)})}
              </Amount>
            ) : null}

            {range.rows.length === 0 ? (
              <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt20}>
                {t('reports.rangeEmpty')}
              </PrimaryText>
            ) : (
              <>
                {range.days <= HEATMAP_MAX_DAYS ? (
                  <MonthCalendarHeatmap
                    transactions={range.rows}
                    period={range.period}
                    dayNames={rotateWeekdays(getWeekdayShortNames(), weekStart)}
                    weekStart={weekStart}
                  />
                ) : null}
                <View style={[gs.mt5, gs.mb10]}>
                  <CategoryDonut transactions={range.rows} categoryBudgets={NO_BUDGETS} onOpenCategory={openCategory} />
                </View>
                {range.days > HEATMAP_MAX_DAYS ? (
                  <PrimaryText token="meta" color={colors.secondaryText} style={[styles.days, gs.mb20]}>
                    {t('reports.rangeHeatmapTooLong')}
                  </PrimaryText>
                ) : null}
              </>
            )}
          </>
        ) : null}
      </ScrollView>
    </PrimaryView>
  );
};

const NO_BUDGETS = {};

const styles = StyleSheet.create({
  // A small line under the dates and under the list, as drawn: 8 above and below, 3 in from the edge.
  days: {marginVertical: 8, marginHorizontal: 3},
});
