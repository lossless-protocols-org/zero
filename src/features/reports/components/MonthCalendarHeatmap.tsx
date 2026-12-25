import React, {useMemo} from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {useThemeColors, type ThemeColors} from '../../../ui/hooks/useThemeColors';
import {isIsoDay, parseDate, toDayKey} from '../../../domain/dates';
import {daysOf, type Period} from '../../../domain/period';
import {formatDisplayDate} from '../../../platform/dateFormat';
import {fromMoneyUnits, toMoneyUnits} from '../../../domain/money';
import {useFormatSpend} from '../../../ui/hooks/useFormatSpend';
import {leadingBlanks, type WeekStartDay} from '../../../platform/weekStart';
import {navigate} from '../../../platform/navigationUtils';
import {gs} from '../../../ui/globalStyles';

interface MonthCalendarHeatmapProps {
  /** Signed spend rows: refunds are negative (domain/periodMath.toSpendRows). */
  transactions: ReadonlyArray<{date: string; amount: number}>;
  /** The days to draw: the month as the user's month start day cuts it (P11), or a picked range. */
  period: Period;
  /** Weekday headers, already rotated to `weekStart`. */
  dayNames: readonly string[];
  weekStart: WeekStartDay;
}

/** A day's level, 1 (least) to 4 (most), from its share of the busiest day. */
type HeatLevel = 1 | 2 | 3 | 4;
const levelOf = (ratio: number): HeatLevel => (ratio >= 0.75 ? 4 : ratio >= 0.5 ? 3 : ratio >= 0.25 ? 2 : 1);
/** The legend: an empty day, then the four levels the days use (NEW-11: it drew a fifth no day had). */
const LEGEND_LEVELS = [0, 1, 2, 3, 4] as const;
const heatOf = (colors: ThemeColors, level: 0 | HeatLevel): string =>
  level === 0
    ? colors.secondaryAccent
    : ([colors.heat1, colors.heat2, colors.heat3, colors.heat4][level - 1] ?? colors.heat4);

/** The month (or range) as a grid shaded by each day's spend; a day opens its transactions. */
export const MonthCalendarHeatmap: React.FC<MonthCalendarHeatmapProps> = ({
  transactions,
  period,
  dayNames,
  weekStart,
}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatSpend = useFormatSpend();

  // Each day's net in exact money units, and the busiest day from the FINAL totals: a running
  // max kept a day's pre-refund peak when its refund came later in the list (audit 2026-11-08).
  const {totalsByDay, maxDayAmount} = useMemo(() => {
    const units = new Map<string, number>();
    for (const transaction of transactions) {
      const dateKey = toDayKey(transaction.date);
      units.set(dateKey, (units.get(dateKey) ?? 0) + toMoneyUnits(transaction.amount));
    }
    const byDay = new Map<string, number>([...units].map(([day, u]) => [day, fromMoneyUnits(u)]));
    const maxAmount = Math.max(0, ...byDay.values());
    return {totalsByDay: byDay, maxDayAmount: maxAmount};
  }, [transactions]);

  // Each day's key, label and colours, once per month, data, theme and
  // language: they were computed for every cell on every render, a dayjs
  // format and a colour parse each (audit 2026-11-08 §8.3).
  const days = useMemo(() => {
    const levelOfDay = (amount: number): HeatLevel => levelOf(maxDayAmount > 0 ? amount / maxDayAmount : 0);
    return daysOf(period).map(dateKey => {
      const total = totalsByDay.get(dateKey);
      const hasTransactions = total !== undefined;
      // A day whose refunds outweigh its spending (signed rows) shades as no spend.
      const shaded = hasTransactions && total > 0;
      const date = formatDisplayDate(dateKey, 'date');
      return {
        dateKey,
        /** The day of its calendar month: a month from the 7th runs 7, 8 … 30, 1 … 6. */
        number: Number(dateKey.slice(8, 10)),
        hasTransactions,
        shaded,
        // RP4: the day's number is onPositiveFill on the two deep steps and the page's ink on the two
        // pale ones, 4.5:1 or more on each (scripts/contrast-check.mjs).
        lightInk: shaded && levelOfDay(total) >= 3,
        // VoiceOver read a bare "5" with no role (2.7.1 iOS pass): the date, and the day's spend when there is one.
        label: hasTransactions ? t('common.fieldValue', {field: date, value: formatSpend(total).text}) : date,
        background: heatOf(colors, shaded ? levelOfDay(total) : 0),
        border: hasTransactions ? colors.positive : colors.secondaryContainerColor,
      };
    });
    // `t` is also the language signal for formatDisplayDate's month names.
  }, [period, totalsByDay, maxDayAmount, colors, formatSpend, t]);
  // Shifted by the week-start preference so the first day lands under its header (0 = Sunday).
  const blanks = leadingBlanks(parseDate(period.start).day(), weekStart);

  // Leading blanks, the days, then blanks to finish the last week: every row
  // holds exactly seven equal columns, so the grid fills any screen width.
  const cells: Array<number | null> = [...Array.from({length: blanks}, () => null), ...days.map((_, i) => i + 1)];
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  const weeks = Array.from({length: cells.length / 7}, (_, w) => cells.slice(w * 7, w * 7 + 7));

  return (
    <>
      <View style={[gs.mt15, styles.grid]}>
        <View style={styles.week}>
          {dayNames.map((day, index) => (
            <View key={`${day}-${index}`} style={[gs.center, styles.cell, styles.header]}>
              {/* Capped: at the largest text the names ran together ("SunMonTue"). */}
              <PrimaryText token="meta" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={GRID_FONT_CAP}>
                {day}
              </PrimaryText>
            </View>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={`week-${w}`} testID="calendar-week" style={styles.week}>
            {week.map((day, i) => {
              if (day === null) {
                const leading = w === 0;
                return (
                  <View
                    key={`${leading ? 'blank' : 'pad'}-${i}`}
                    testID={leading ? 'calendar-blank' : 'calendar-pad'}
                    style={[gs.border1, styles.cell, styles.blank]}
                  />
                );
              }
              const cell = days[day - 1];
              if (!cell) {
                return null; // `day` runs 1 to the length of `days`
              }
              return (
                <TouchableOpacity
                  key={cell.dateKey}
                  accessibilityRole="button"
                  accessibilityLabel={cell.label}
                  hitSlop={DAY_HIT_SLOP}
                  style={[
                    styles.day,
                    gs.center,
                    gs.rounded8,
                    gs.border1,
                    styles.cell,
                    {backgroundColor: cell.background, borderColor: cell.border},
                  ]}
                  onPress={() => {
                    if (isIsoDay(cell.dateKey)) {
                      navigate('EverydayTransactionScreen', {isDate: cell.dateKey});
                    }
                  }}>
                  <PrimaryText
                    token="meta"
                    weight={cell.hasTransactions ? 'semibold' : 'regular'}
                    color={cell.lightInk ? colors.onPositiveFill : colors.primaryText}
                    // I-453 (REP-049): at the largest text a full-size "10" spilt out of its seventh of
                    // the row and a "5" lost its foot. It grows as the weekday names do; the day's date
                    // and spend are spoken in full and its list is a tap away at any size.
                    numberOfLines={1}
                    maxFontSizeMultiplier={GRID_FONT_CAP}
                    variant="number">
                    {cell.number}
                  </PrimaryText>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>

      <View style={[gs.rowCenter, gs.justifyCenter, gs.mt10, gs.mb10, gs.gap4]}>
        <PrimaryText token="micro" color={colors.secondaryText}>
          {t('reports.less')}
        </PrimaryText>
        {LEGEND_LEVELS.map(level => (
          <View
            key={`legend-${level}`}
            testID="heat-legend-step"
            style={[
              gs.size16,
              gs.rounded3,
              gs.border1,
              {backgroundColor: heatOf(colors, level), borderColor: colors.secondaryContainerColor},
            ]}
          />
        ))}
        <PrimaryText token="micro" color={colors.secondaryText}>
          {t('reports.more')}
        </PrimaryText>
      </View>
    </>
  );
};

const CELL_GAP = 4;
/** How far the grid's words grow with the system text: a seventh of a phone's row holds "30" or "Sun" no larger. */
const GRID_FONT_CAP = 1.3;
// Days are drawn 36 pt tall (a 44 pt grid made the month tall); the slop keeps
// a 44 pt target (M30) and stays inside the 4 pt gap to the next week.
const DAY_HEIGHT = 36;
const DAY_HIT_SLOP = {top: 4, bottom: 4};

const styles = StyleSheet.create({
  grid: {gap: CELL_GAP},
  week: {flexDirection: 'row', gap: CELL_GAP},
  // Equal shares of the row, whatever the phone's width (was a fixed 13.5%,
  // which left a different gap at the right edge on every screen).
  cell: {flex: 1},
  day: {height: DAY_HEIGHT},
  // Same 1 pt border as a day, invisible: Yoga counts a border in a flex
  // item's minimum basis, so a borderless blank shifted the first week's
  // columns by up to 3.7 pt against the rest (measured on an iPhone 16).
  blank: {borderColor: 'transparent'},
  header: {minHeight: 28},
});
