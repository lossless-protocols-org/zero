import React, {useCallback, useMemo, useState, type ReactNode} from 'react';
import {ScrollView, StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {IconButton} from '../../../ui/atoms/IconButton';
import {PeriodTitle} from '../../../ui/molecules/PeriodTitle';
import {HintDisclosure} from '../../../ui/molecules/HintDisclosure';
import {SegmentedControl} from '../../../ui/molecules/SegmentedControl';
import {tileIcon} from '../trendTileIcon';
import {Amount} from '../../../ui/atoms/Amount';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useLargeText} from '../../../ui/hooks/useLargeText';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useFormatSpend} from '../../../ui/hooks/useFormatSpend';
import {useMonthStartDay} from '../../../ui/hooks/useMonthStartDay';
import {useAppSelector} from '../../../store/hooks';
import {selectCategoryData} from '../../../store/slices/categoryDataSlice';
import {displayCategoryName} from '../../../i18n/displayNames';
import {formatMonthLabel, getMonthNames, getMonthNamesShort} from '../../../platform/dateFormat';
import {logRejection} from '../../../platform/errorLog';
import {monthIndexOfKey, periodFor} from '../../../domain/period';
import {
  categorySeries,
  rangeTotal,
  topCategories,
  trendColumns,
  usualSpending,
  type TrendPoint,
} from '../../../domain/trends';
import type {TrendTile} from '../../../domain/trendTiles';
import {gs, TABS_GAP} from '../../../ui/globalStyles';
import {TrendCategoryRows} from '../components/TrendCategoryRows';
import {TrendColumns} from '../components/TrendColumns';
import {TrendTiles} from '../components/TrendTiles';
import {TREND_CHOICES, useTrends, type TrendLength} from '../hooks/useTrends';
import {useReportWords} from '../hooks/useReportWords';
import {useSharePdf} from '../hooks/useSharePdf';
import {insightText} from '../insightText';
import {trendsReportDoc} from '../reportDocs';
import {formatBalance, signedAmount} from '../../../ui/accountWords';
import {usePeriodArticulation} from '../../../ui/hooks/usePeriodArticulation';
import {lastDayOf} from '../../../domain/period';
import {SectionHeader} from '../../../ui/molecules/SectionHeader';
import {useMonthNavigation} from '../../../ui/hooks/useMonthNavigation';

/** The categories listed under the chart: the ones that matter in the months shown. */
const MAX_CATEGORIES = 6;

interface TrendsBodyProps {
  /**
   * What sits above the body, pinned: Reports' bar and Month/Trends switch, or the
   * Trends route's own bar. Handed the share action, so the one bar shares this body.
   */
  renderHeader: (share: ReactNode) => ReactNode;
}

/** A month as PeriodTitle names it: alone this year, short another year; in full when said. */
const periodWords = (point: TrendPoint, thisYear: string) => ({
  label: formatMonthLabel(point.period),
  // A month that starts on another day is named by its days, which have no shorter form.
  name:
    Number(point.period.start.slice(8, 10)) === 1
      ? (getMonthNames()[monthIndexOfKey(point.key)] ?? formatMonthLabel(point.period))
      : formatMonthLabel(point.period),
  shortLabel: formatMonthLabel(point.period, 'monthYear'),
  isCurrentYear: point.key.slice(0, 4) === thisYear,
});

/**
 * Trends (3.0 Pro, plan P12; redesigned as one chart): the user's last 3, 6
 * or 12 months as columns, each as tall as the money that came in and split
 * into spent and kept, with the figures of the tapped month above them; what
 * stood out in the last finished month as tiles; and the categories that
 * matter, each of which can take over the chart. Every figure is a sum of the
 * user's own entries, read by the same rules as Home and Reports; nothing is
 * forecast and nothing is advised.
 *
 * A body, not a screen (RP7, design audit 2026-12): Reports shows it as its
 * second tab under one bar, and the Trends route keeps it for a link. It
 * lives in `pro/`, so only ProStack imports it (law L8).
 */
export const TrendsBody: React.FC<TrendsBodyProps> = ({renderHeader}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const largeText = useLargeText();
  const formatAmount = useFormatAmount();
  // B183: a month of net refunds says its Spent as Home and Reports do ("₹500 back"), not "-₹500".
  const formatSpend = useFormatSpend();
  const spentText = (point: TrendPoint): string => formatSpend(point.spent).text;
  const [length, setLength] = useState<TrendLength>(6);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const trends = useTrends(length);
  // F63 (A-023, I-045): the window ends at the month chosen in Month, and the chevrons step it.
  const nav = useMonthNavigation();
  const {shiftMonth} = nav;
  const shift = useCallback(
    (delta: -1 | 1) => {
      // A tapped column belongs to the window being left.
      setPickedKey(null);
      shiftMonth(delta);
    },
    [shiftMonth],
  );
  const categories = useAppSelector(selectCategoryData);
  const {words, format} = useReportWords();
  const pdf = useSharePdf();
  const startDay = useMonthStartDay();

  const categoryName = useCallback(
    (id: string): string => {
      const found = categories.find(category => category.id === id);
      return found ? displayCategoryName(found.name, t) : t('reports.pdfUncategorised');
    },
    [categories, t],
  );
  // A month is named by the month it starts in, whatever day that is: "Jun 7" under a column read as one day.
  // A month key as its name and year ("August 2026"), for the sentences.
  const monthYearOfKey = (key: string): string => formatMonthLabel(periodFor(key));
  const shortOfKey = (key: string): string => getMonthNamesShort()[monthIndexOfKey(key)] ?? key;
  const shortLabel = (point: TrendPoint): string => shortOfKey(point.key);
  const fullLabel = (point: TrendPoint): string => formatMonthLabel(point.period, 'monthYear');

  const shown = trends.ready ? trends.shown : NO_POINTS;
  const tops = useMemo(() => topCategories(shown, MAX_CATEGORIES), [shown]);
  // A picked category that is no longer listed (a shorter stretch) falls back to all spending.
  const category = categoryId !== null && tops.includes(categoryId) ? categoryId : null;
  const chart = useMemo(() => trendColumns(shown, category ?? undefined), [shown, category]);
  // The newest month shown: this month (still running) unless an earlier month is chosen in Month.
  const newest = shown.at(-1) ?? null;
  // The month still running is drawn paler, said "so far" and is in no average; an earlier window has none.
  const runningKey = trends.ready && shown.some(point => point.key === trends.runningKey) ? trends.runningKey : null;
  const isRunning = (point: TrendPoint): boolean => point.key === runningKey;
  const usual = usualSpending(
    shown.filter(point => !isRunning(point)),
    category ?? undefined,
  );
  const usualShare = usual !== null && usual > 0 && chart.scale > 0 ? Math.min(usual / chart.scale, 1) : null;

  const finished = trends.ready ? trends.finished : null;
  // The month whose figures are shown: the tapped one, else this month so far (board a-trends,
  // REP-3: "November 2026 so far"). What stood out is still read from the last finished month.
  const selected = shown.find(point => point.key === pickedKey) ?? newest;
  // The rest of the sum for the month whose figures are shown (thesis S4, S6): under Kept.
  const whole = usePeriodArticulation(selected?.period.start ?? null, selected ? lastDayOf(selected.period) : null);
  const soFar = (point: TrendPoint, label: string): string =>
    isRunning(point) ? t('trends.thisMonthSoFar', {month: label}) : label;

  // Whole units in a sentence: paise in an average are noise.
  const money = (amount: number): string => formatAmount(Math.round(amount));
  const insightLines = trends.ready
    ? trends.insights.map(insight => insightText(insight, t, money, categoryName, monthYearOfKey))
    : [];

  // A category's own icon for the biggest-category tile ('' for none).
  const categoryIcon = (id: string): string => categories.find(found => found.id === id)?.icon ?? '';
  const tileView = (tile: TrendTile, index: number) => ({
    ...tileFigures(tile, index),
    icon: tileIcon(tile, categoryIcon),
  });
  const tileFigures = (tile: TrendTile, index: number) => {
    const key = `${tile.kind}-${index}`;
    if (tile.kind === 'keptShareChange') {
      const up = tile.direction === 'up';
      return {
        key,
        // T5: the share itself, then its usual ("74%", "kept, usually 16%"); the spoken line says the change.
        figure: t('trends.percent', {percent: tile.share}),
        words: t('trends.tileKeptUsual', {usual: tile.usual}),
        spoken: t(up ? 'trends.tileKeptUpSpoken' : 'trends.tileKeptDownSpoken', {
          count: tile.value,
          share: tile.share,
          usual: tile.usual,
        }),
      };
    }
    const spoken = insightText(tile.insight, t, money, categoryName, monthYearOfKey);
    const change = (direction: 'up' | 'down'): string =>
      t(direction === 'up' ? 'trends.changeUp' : 'trends.changeDown', {percent: tile.value});
    switch (tile.kind) {
      case 'keptShare':
        return {
          key,
          spoken,
          figure: t('trends.percent', {percent: tile.value}),
          words: t('trends.tileKept'),
          tone: 'good' as const,
        };
      case 'spentMoreThanReceived':
        return {key, spoken, figure: money(tile.value), words: t('trends.tileOver'), tone: 'bad' as const};
      case 'biggestCategory':
        return {
          key,
          spoken,
          figure: t('trends.percent', {percent: tile.value}),
          words: t('trends.tileBiggest', {name: categoryName(tile.categoryId)}),
        };
      case 'spendingAgainstUsual':
        return {key, spoken, figure: change(tile.direction), words: t('trends.tileUsual')};
      case 'lowestSpending':
      case 'highestSpending':
        return {
          key,
          spoken,
          figure: t(tile.kind === 'lowestSpending' ? 'trends.tileLowest' : 'trends.tileHighest'),
          // T4: "since Aug", the first month of the stretch; "of 7 months" counted months not on the chart.
          words: t('trends.tileSince', {month: shortOfKey(tile.insight.since)}),
        };
      case 'categoryAgainstUsual':
        return {
          key,
          spoken,
          figure: change(tile.direction),
          words: t('trends.tileCategoryUsual', {name: categoryName(tile.categoryId)}),
        };
    }
  };
  const tiles = trends.ready ? trends.tiles.map(tileView) : [];

  // T1: untapped, each row is the category's sum over the months shown (board a-trends); a tapped
  // column switches the rows to that month, and the section's label says which.
  const rowMonth = shown.find(point => point.key === pickedKey) ?? null;
  const rowsLabel = rowMonth
    ? soFar(rowMonth, formatMonthLabel(rowMonth.period))
    : t('trends.months', {count: shown.length});
  const categoryRows = tops.map(id => {
    const amount = formatAmount(rowMonth ? (rowMonth.byCategory[id] ?? 0) : rangeTotal(shown, id));
    const name = categoryName(id);
    return {
      id,
      name,
      series: categorySeries(shown, id),
      amount,
      spoken: rowMonth
        ? t('trends.categoryMonthSpoken', {name, amount, month: rowsLabel})
        : t('trends.categoryRangeSpoken', {name, amount, months: rowsLabel}),
    };
  });

  const sharePdf = () => {
    const first = shown[0];
    const last = shown.at(-1);
    if (!first || !last) {
      return Promise.resolve();
    }
    return pdf.share(
      () =>
        trendsReportDoc(
          {
            // "Jun 2026 – Nov 2026" for calendar months; with a start day, the stretch's first and last day,
            // with the year (a document is read later).
            rangeLabel:
              Number(first.period.start.slice(8, 10)) === 1
                ? t('reports.rangeLabel', {from: fullLabel(first), to: fullLabel(last)})
                : formatMonthLabel({start: first.period.start, next: last.period.next}, 'monthYear', 0),
            months: shown.map(point => ({label: fullLabel(point), point})),
            insights: insightLines,
            categories: categories.map(item => ({id: item.id ?? '', name: displayCategoryName(item.name, t)})),
          },
          // The heading names the month the facts are about, as the screen's does.
          finished ? {...words, whatStoodOut: t('trends.stoodOut', {month: fullLabel(finished)})} : words,
          format,
        ),
      `zero trends ${first.key} ${last.key}`,
    );
  };

  const card = [gs.p15, gs.rounded12, gs.mb15, {backgroundColor: colors.containerColor}];
  const runningWords =
    newest && isRunning(newest)
      ? startDay === 1
        ? t('trends.monthStillRunning', {month: shortLabel(newest)})
        : t('trends.startsOn', {day: startDay})
      : '';
  const figure = (
    key: string,
    label: string,
    spoken: string,
    value: string,
    more?: {color?: string; swatch?: string; note?: string},
  ) => (
    // TRD-026 (F78): at large text a third of the row split "Spent" into "Spe/nt"; each figure takes the row.
    <View key={key} style={largeText ? styles.figureWhole : styles.figure} accessible accessibilityLabel={spoken}>
      <View style={[gs.rowCenter, gs.gap4]}>
        {more?.swatch ? <View style={[styles.swatch, {backgroundColor: more.swatch}]} /> : null}
        <PrimaryText token="meta" color={colors.secondaryText}>
          {label}
        </PrimaryText>
      </View>
      <Amount token="barTitle" weight="semibold" color={more?.color}>
        {value}
      </Amount>
      {more?.note ? (
        <PrimaryText token="meta" color={colors.secondaryText}>
          {more.note}
        </PrimaryText>
      ) : null}
    </View>
  );
  const fieldValue = (field: string, value: string): string => t('common.fieldValue', {field, value});

  // The share action for whichever bar sits above (PD1, RP7): a 48 IconButton. No ProSlot (X24): this
  // body is only mounted with Pro, and Pro's capabilities are all or nothing (capsOf).
  const share = (
    <IconButton
      icon="share-2"
      onPress={() => logRejection(sharePdf())}
      disabled={!trends.ready || trends.failed || trends.empty}
      busy={pdf.sharing}
      accessibilityLabel={t('reports.sharePdf')}
    />
  );
  const thisYear = String(new Date().getFullYear());

  return (
    <>
      {renderHeader(share)}
      <ScrollView testID="trends-body" showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {trends.failed ? (
          // B184: also when an earlier read worked. Figures from before the change that asked for this
          // read are no longer the record, and showing them said nothing had gone wrong.
          <PrimaryText token="meta" color={colors.error} accessibilityLiveRegion="polite">
            {t('trends.loadFailed')}
          </PrimaryText>
        ) : !trends.ready ? null : trends.empty || !selected || !newest ? (
          <PrimaryText token="meta" color={colors.secondaryText}>
            {t('trends.empty')}
          </PrimaryText>
        ) : (
          <>
            <View style={card}>
              <View style={[gs.rowBetweenCenter, gs.wrap, gs.gap8]}>
                {/* P4-H7: the period as Reports and Home name it, at 17; "so far" while it runs. */}
                <PeriodTitle
                  period={periodWords(selected, thisYear)}
                  size="bar"
                  suffix={isRunning(selected) ? t('trends.soFar') : undefined}
                  onShift={shift}
                  canGoForward={nav.canGoForward}
                  testID="trends-period"
                />
                <SegmentedControl
                  width="content"
                  options={TREND_CHOICES.map(key => ({
                    key,
                    label: t(`trends.range${key}`),
                    spoken: t('trends.months', {count: key}),
                  }))}
                  value={length}
                  onChange={setLength}
                />
              </View>

              {/* The figures of the tapped month. They wrap onto more lines when the text is large. */}
              <View style={[gs.row, gs.wrap, gs.itemsStart, gs.gap12, styles.figures]}>
                {category === null ? (
                  <>
                    {figure(
                      'received',
                      t('trends.moneyIn'),
                      fieldValue(t('trends.received'), formatAmount(selected.received)),
                      formatAmount(selected.received),
                    )}
                    {figure(
                      'spent',
                      t('trends.spent'),
                      fieldValue(t('trends.spent'), spentText(selected)),
                      spentText(selected),
                    )}
                    {figure(
                      'kept',
                      t('trends.kept'),
                      fieldValue(t('trends.kept'), formatBalance(formatAmount, selected.kept)),
                      formatBalance(formatAmount, selected.kept),
                      {
                        // Below zero the figure says so itself (its sign), as well as its colour.
                        color: selected.kept >= 0 ? colors.positive : colors.owed,
                        // T2 (REP-3 kept): a month still running is no result yet, so its share is not said.
                        note:
                          selected.received > 0 && !isRunning(selected)
                            ? t('trends.keptShare', {percent: Math.round((selected.kept / selected.received) * 100)})
                            : undefined,
                      },
                    )}
                  </>
                ) : (
                  <>
                    {figure(
                      'category',
                      t('trends.spentOn', {name: categoryName(category)}),
                      fieldValue(
                        t('trends.spentOn', {name: categoryName(category)}),
                        formatAmount(selected.byCategory[category] ?? 0),
                      ),
                      formatAmount(selected.byCategory[category] ?? 0),
                      {swatch: colors.secondaryText},
                    )}
                    <TouchableOpacity
                      onPress={() => setCategoryId(null)}
                      accessibilityRole="button"
                      style={[gs.px12, gs.rounded12, gs.minTouch, {backgroundColor: colors.secondaryAccent}]}>
                      <PrimaryText token="meta" weight="semibold" color={colors.secondaryText}>
                        {t('trends.allCategories')}
                      </PrimaryText>
                    </TouchableOpacity>
                  </>
                )}
              </View>

              {category === null && whole ? (
                <PrimaryText token="meta" weight="regular" color={colors.secondaryText} style={styles.gaps}>
                  {t('trends.gapsLine', {
                    value: signedAmount(formatAmount, whole.revaluations),
                    unexplained: signedAmount(formatAmount, whole.adjustments),
                    gross: formatAmount(whole.grossAdjustments),
                  })}
                </PrimaryText>
              ) : null}
              <View style={styles.chart}>
                <TrendColumns
                  columns={shown.map((point, index) => ({
                    key: point.key,
                    label: shortLabel(point),
                    spoken:
                      category === null
                        ? t('trends.columnLabel', {
                            month: soFar(point, formatMonthLabel(point.period)),
                            received: formatAmount(point.received),
                            spent: spentText(point),
                            kept: formatBalance(formatAmount, point.kept),
                          })
                        : t('trends.barLabel', {
                            month: soFar(point, formatMonthLabel(point.period)),
                            value: formatAmount(point.byCategory[category] ?? 0),
                          }),
                    spent: chart.columns[index]?.spent ?? 0,
                    kept: chart.columns[index]?.kept ?? 0,
                    over: chart.columns[index]?.over ?? 0,
                  }))}
                  selectedKey={selected.key}
                  runningKey={runningKey}
                  usual={usualShare}
                  // F62 (A-022, I-043): tapping the picked column again, or the newest (shown untapped), lets
                  // the pick go, so the rows are the months' totals again.
                  onSelect={key => setPickedKey(current => (current === key || key === newest.key ? null : key))}
                />
              </View>

              <View style={[gs.rowCenter, gs.wrap, gs.gap6, gs.mt10]}>
                {usualShare === null ? null : (
                  <View style={[gs.row, gs.gap2]}>
                    {LEGEND_DASHES.map(dash => (
                      <View key={dash} style={[styles.dash, {backgroundColor: colors.primaryText}]} />
                    ))}
                  </View>
                )}
                <PrimaryText token="meta" weight="regular" color={colors.secondaryText} style={gs.flexShrink}>
                  {usualShare === null
                    ? runningWords
                    : runningWords === ''
                      ? t('trends.usualLegend')
                      : t('trends.usualAndRunning', {usual: t('trends.usualLegend'), running: runningWords})}
                </PrimaryText>
              </View>
              {trends.finishedMonths < 2 ? (
                <PrimaryText token="meta" color={colors.secondaryText} style={gs.mt8}>
                  {t('trends.needTwoMonths')}
                </PrimaryText>
              ) : null}
            </View>

            {finished && (tiles.length > 0 || trends.finishedMonths >= 2) ? (
              <View style={gs.mb15}>
                <SectionHeader title={t('trends.stoodOutIn', {month: shortLabel(finished)})} />
                {tiles.length === 0 ? (
                  <PrimaryText token="meta">
                    {/* B182: a month with no spending (no entry, or refunds alone) has nothing to set
                        against the months before it; "close to" them is only said of one that spent. */}
                    {t(finished.spent > 0 ? 'trends.nothingStoodOut' : 'trends.nothingToCompare', {
                      month: fullLabel(finished),
                    })}
                  </PrimaryText>
                ) : (
                  <TrendTiles tiles={tiles} />
                )}
              </View>
            ) : null}

            <TrendCategoryRows
              title={t('trends.categories')}
              trailing={rowsLabel}
              rows={categoryRows}
              selectedId={category}
              hint={t('trends.showInChart')}
              onPress={id => setCategoryId(current => (current === id ? null : id))}
            />
            {/* Not a figure of the record (thesis S3): said once, under everything it covers; it stays
                as a chip once learnt (B5 §6, required). */}
            <View style={styles.notFigures}>
              <HintDisclosure
                id="trends.notFigures"
                mode="required"
                text={t('trends.notFigures')}
                short={t('trends.notFiguresShort')}
              />
            </View>
          </>
        )}
      </ScrollView>
    </>
  );
};

const NO_POINTS: readonly TrendPoint[] = [];
const LEGEND_DASHES = [0, 1, 2] as const;

const styles = StyleSheet.create({
  // Owner walk 2026-12-12: the first card butted against the Month/Trends row; Month's gap (TABS_GAP).
  scroll: {paddingTop: TABS_GAP, paddingBottom: 80},
  // Three to a row on a phone; fewer to a row when the text is large and a figure needs the width.
  figure: {flexGrow: 1, flexBasis: 84},
  figureWhole: {flexGrow: 1, flexBasis: '100%'},
  swatch: {width: 8, height: 8, borderRadius: 2},
  dash: {width: 4, height: 1},
  figures: {marginTop: 12},
  gaps: {marginTop: 6},
  chart: {marginTop: 14},
  notFigures: {marginTop: 10, marginHorizontal: 3},
});
