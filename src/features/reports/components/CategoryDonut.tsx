import React, {useCallback, useMemo, useState} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {displayCategoryName} from '../../../i18n/displayNames';
import {DonutChart} from './DonutChart';
import {PieChartLabels} from './PieChartLabels';
import {HintDisclosure} from '../../../ui/molecules/HintDisclosure';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {navigate} from '../../../platform/navigationUtils';
import {fromMoneyUnits, toMoneyUnits} from '../../../domain/money';
import type {CategoryRef} from '../../../domain/types';

/** Slice key for expenses whose category row is missing. */
const UNCATEGORISED_KEY = '__uncategorised__';

/** Fallback slice color for expenses whose category record has no color. */
const DEFAULT_SLICE_COLOR = '#758595';

interface CategoryDonutProps {
  /**
   * The month's signed spend rows (domain/periodMath.toSpendRows): expenses,
   * and refunds as negative amounts under their expense's category.
   */
  transactions: ReadonlyArray<{amount: number; category?: CategoryRef}>;
  categoryBudgets: Readonly<Record<string, {amount: number}>>;
  /** YYYY-MM, for the category drill-down of a month. */
  yearMonth?: string;
  /** Opens a category's rows for other days (a picked range). Takes over from `yearMonth`. */
  onOpenCategory?: (categoryId: string) => void;
}

/**
 * Spend per category as a donut with a legend; slices can be hidden and opened.
 * Every category with a total is a row, so the rows add up to the period's
 * Spent. A category whose refunds outweigh its spending has a total below
 * zero (thesis §19 G16): it is listed as it is, with no wedge.
 */
export const CategoryDonut: React.FC<CategoryDonutProps> = ({
  transactions,
  categoryBudgets,
  yearMonth,
  onOpenCategory,
}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();

  // Selection lives here so the ring and the legend stay in step.
  const [activeSlice, setActiveSlice] = useState<string | null>(null);
  // Categories hidden from the chart (review: "the ability to turn off certain
  // categories"). Screen-local: a hidden slice is a reading aid, not a
  // preference, so it is not persisted. It lasts as long as this component is
  // mounted: over month and tab changes (the tab stays mounted), until Trends
  // takes Month's place or zero restarts (REP-113).
  const [excludedKeys, setExcludedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const toggleExcluded = useCallback((key: string) => {
    setExcludedKeys(current => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
    setActiveSlice(current => (current === key ? null : current));
  }, []);

  const pieChartData = useMemo(() => {
    const categoryMap = new Map<string, {name: string; color: string; id?: string; icon?: string; amount: number}>();

    transactions.forEach(({amount, category}) => {
      const categoryName = category?.name ? displayCategoryName(category.name, t) : t('common.unknown');
      // Grouped by id, not by the shown name: a translated seed name and a
      // category the user typed with the same word must stay two slices (M32).
      const sliceKey = category?.id ?? UNCATEGORISED_KEY;

      const existing = categoryMap.get(sliceKey);
      if (existing) {
        existing.amount = fromMoneyUnits(toMoneyUnits(existing.amount) + toMoneyUnits(amount));
      } else {
        // Spread first so the fallbacks below actually win over null/undefined
        // fields on the category record.
        categoryMap.set(sliceKey, {
          ...category,
          name: categoryName,
          color: category?.color ?? DEFAULT_SLICE_COLOR,
          amount,
        });
      }
    });

    // A category whose refunds outweigh its spending has no wedge; its row shows the total as it is.
    return Array.from(categoryMap.entries())
      .filter(([, item]) => item.amount !== 0)
      .map(([key, item]) => ({
        key,
        label: item.name,
        value: item.amount,
        color: item.color,
        categoryId: item.id,
        categoryIcon: item.icon,
      }));
  }, [transactions, t]);

  const visibleSlices = useMemo(
    () => pieChartData.filter(slice => slice.value > 0 && !excludedKeys.has(slice.key)),
    [pieChartData, excludedKeys],
  );

  const handleCategoryPress = useCallback(
    (categoryId: string) => {
      if (onOpenCategory) {
        onOpenCategory(categoryId);
      } else if (yearMonth !== undefined) {
        navigate('CategoryTransactionScreen', {categoryId, yearMonth});
      }
    },
    [yearMonth, onOpenCategory],
  );
  const opens = onOpenCategory !== undefined || yearMonth !== undefined;

  return (
    <View>
      <DonutChart
        data={visibleSlices}
        colors={colors}
        formatValue={formatAmount}
        onSelectionChange={setActiveSlice}
        accessibilityLabel={t('reports.donutLabel')}
      />
      {/* RP6: nothing visible said what the eye does; said while it teaches, then an (i). */}
      <HintDisclosure id="reports.eyeHint" text={t('reports.eyeHint')} />
      <PieChartLabels
        slices={pieChartData}
        colors={colors}
        activeKey={activeSlice}
        excludedKeys={excludedKeys}
        onToggleExclude={toggleExcluded}
        categoryBudgets={categoryBudgets}
        onCategoryPress={opens ? handleCategoryPress : undefined}
      />
    </View>
  );
};
