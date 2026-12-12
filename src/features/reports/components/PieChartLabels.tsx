import {StyleSheet, TouchableOpacity, View} from 'react-native';

const TRANSPARENT = 'transparent';
import React, {useCallback, useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Amount} from '../../../ui/atoms/Amount';
import {Icon} from '../../../ui/atoms/Icons';
import {IconButton} from '../../../ui/atoms/IconButton';
import type {ThemeColors} from '../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {formatPercent} from '../../../platform/numberFormat';
import {categoryShare, shareBase} from '../../../domain/categoryShare';
import {gs, SPACE} from '../../../ui/globalStyles';
import {rowCardGap} from '../../../ui/molecules/Row';
import {useLargeText} from '../../../ui/hooks/useLargeText';

interface Label {
  /** Identity (the category id): selection and hiding match on it. */
  key: string;
  /** The category name as shown. */
  label: string;
  value: number;
  color: string;
  categoryId?: string;
  categoryIcon?: string;
}

interface PieChartLabelsProps {
  colors: ThemeColors;
  slices: Array<Label>;
  /** Key of the slice selected in the chart, so the rows stay in sync. */
  activeKey?: string | null;
  /** Slice keys the user has hidden from the chart; rows render dimmed. */
  excludedKeys?: ReadonlySet<string>;
  onToggleExclude?: (key: string) => void;
  /** Per-category monthly budget in force, keyed by category id. */
  categoryBudgets?: Record<string, {amount: number}>;
  onCategoryPress?: (categoryId: string) => void;
}

export const PieChartLabels: React.FC<PieChartLabelsProps> = React.memo(
  ({colors, slices, activeKey, excludedKeys, onToggleExclude, categoryBudgets, onCategoryPress}) => {
    const {t} = useTranslation();
    const formatAmount = useFormatAmount();
    // Percentages are of what is SHOWN: hiding a category re-bases the rest,
    // which is the point of hiding it (the review asked to drop a dominant
    // slice to read the others).
    // Only the wedges: a category below zero (refunds past its spending, thesis §19 G16) has none, and no share.
    // One rule with the PDFs (domain/categoryShare, M10).
    const total = useMemo(
      () => shareBase(slices.filter(s => !excludedKeys?.has(s.key)).map(s => s.value)),
      [slices, excludedKeys],
    );
    const sorted = useMemo(() => [...slices].sort((a, b) => b.value - a.value), [slices]);

    const handlePress = useCallback(
      (slice: Label) => {
        if (onCategoryPress && slice.categoryId) {
          onCategoryPress(slice.categoryId);
        }
      },
      [onCategoryPress],
    );

    const isTappable = !!onCategoryPress;
    // F78 (A-039, I-042): at large text the name takes a line of its own and wraps, where it was cut
    // to "Shopp…" or "S." beside the figures, the eye and the chevron.
    const largeText = useLargeText();
    const nameLine = (slice: Label, own: boolean) => {
      const name = (
        <PrimaryText
          token="meta"
          color={colors.primaryText}
          numberOfLines={own ? undefined : 1}
          style={own ? gs.flexShrink : gs.flex1}>
          {slice.label}
        </PrimaryText>
      );
      return own ? (
        <View style={[gs.rowCenter, gs.gap8]}>
          <View style={[gs.size10, gs.roundedFull, {backgroundColor: slice.color}]} />
          {name}
        </View>
      ) : (
        <>
          <View style={[gs.size10, gs.roundedFull, {backgroundColor: slice.color}]} />
          {name}
        </>
      );
    };

    return (
      <View style={gs.mt20}>
        {sorted.map(slice => {
          const excluded = excludedKeys?.has(slice.key) ?? false;
          const below = slice.value < 0;
          const share = excluded ? null : categoryShare(slice.value, total);
          // A share under one percent is "<1%" (board a-reports): never "0%", and never
          // rounded up to "1%" (REP-2).
          const pctText =
            excluded || below
              ? '–'
              : share?.kind === 'underOne'
                ? t('reports.underOnePercent', {percent: formatPercent(1)})
                : formatPercent(share?.kind === 'percent' ? share.percent : 0);
          // The total as it is: below zero it carries its sign.
          const amountText = below ? `−${formatAmount(-slice.value)}` : formatAmount(slice.value);
          const isActive = activeKey === slice.key;
          const budget = slice.categoryId ? categoryBudgets?.[slice.categoryId] : undefined;
          const budgetRatio = budget ? slice.value / budget.amount : 0;
          const overBudget = !!budget && slice.value > budget.amount;
          const content = (
            <View
              testID={`category-card-${slice.key}`}
              style={[
                gs.rounded12,
                rowCardGap,
                gs.px14,
                styles.row,
                // Owner walk 2026-12-12: the eye's 48 box is the card's height (it was 70, 10 above and
                // below the box). A budget line, or the stacked large-text layout, keeps room of its own.
                largeText ? styles.roomAbove : undefined,
                budget || largeText ? styles.roomBelow : undefined,
                excluded ? styles.excluded : undefined,
                // Mirrors the chart's selection so the two read as one control.
                {backgroundColor: colors.secondaryAccent, borderColor: isActive ? slice.color : TRANSPARENT},
              ]}>
              {largeText ? nameLine(slice, true) : null}
              <View style={[gs.rowCenter, gs.gap8, largeText ? styles.figuresBelow : undefined]}>
                {largeText ? null : nameLine(slice, false)}
                <Amount token="meta" weight="semibold" color={colors.primaryText}>
                  {amountText}
                </Amount>
                {/* RP4: ink on a neutral pill (the colour on its own tint failed 4.5:1); the colour is the dot's. */}
                <View
                  style={[gs.px5, gs.py3, gs.rounded5, styles.pct, {backgroundColor: colors.secondaryContainerColor}]}>
                  <PrimaryText token="micro" weight="semibold" variant="number" color={colors.primaryText}>
                    {pctText}
                  </PrimaryText>
                </View>
                {/* RP3: the eye owns its 48 box; slop never reached past the row on Android. */}
                {onToggleExclude && !below ? (
                  <IconButton
                    icon={excluded ? 'eye-off' : 'eye'}
                    onPress={() => onToggleExclude(slice.key)}
                    color={colors.secondaryText}
                    accessibilityLabel={
                      excluded
                        ? t('reports.showCategory', {name: slice.label})
                        : t('reports.hideCategory', {name: slice.label})
                    }
                  />
                ) : null}
                {isTappable && <Icon name="chevron-right" size={14} color={colors.secondaryText} />}
              </View>
              {budget ? (
                <View style={gs.mt8}>
                  <View style={[gs.rounded4, gs.h4, {backgroundColor: colors.secondaryContainerColor}]}>
                    <View
                      style={[
                        gs.rounded4,
                        gs.h4,
                        {
                          width: `${Math.max(0, Math.min(budgetRatio * 100, 100))}%`,
                          backgroundColor: overBudget ? colors.attention : slice.color,
                        },
                      ]}
                    />
                  </View>
                  <Amount
                    weight="medium"
                    token="micro"
                    color={overBudget ? colors.attention : colors.secondaryText}
                    style={gs.mt3}>
                    {t('reports.categoryBudgetLine', {
                      spent: amountText,
                      budget: formatAmount(budget.amount),
                    })}
                  </Amount>
                </View>
              ) : null}
            </View>
          );

          if (isTappable) {
            const toggleLabel = excluded
              ? t('reports.showCategory', {name: slice.label})
              : t('reports.hideCategory', {name: slice.label});
            return (
              <TouchableOpacity
                key={slice.key}
                onPress={() => handlePress(slice)}
                accessibilityRole="button"
                accessibilityHint={t('reports.openCategoryHint')}
                // One element for a screen reader, which reaches nothing inside it: so the
                // row says its figures, and the eye is its action. VoiceOver could not hide
                // a category from the chart (found on the iPhone, 2026-11-09).
                accessibilityLabel={[
                  slice.label,
                  amountText,
                  excluded || below ? '' : pctText,
                  budget
                    ? t('reports.categoryBudgetLine', {
                        spent: amountText,
                        budget: formatAmount(budget.amount),
                      })
                    : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
                accessibilityActions={onToggleExclude && !below ? [{name: 'toggle', label: toggleLabel}] : undefined}
                onAccessibilityAction={event => {
                  if (event.nativeEvent.actionName === 'toggle') {
                    onToggleExclude?.(slice.key);
                  }
                }}
                activeOpacity={0.7}>
                {content}
              </TouchableOpacity>
            );
          }

          return <View key={slice.key}>{content}</View>;
        })}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  // Row's regular measure (52): the 48 eye box and the 1 border, and a 48 target without the eye.
  row: {borderWidth: 1, minHeight: 52, justifyContent: 'center'},
  roomAbove: {paddingTop: SPACE.sm},
  roomBelow: {paddingBottom: SPACE.sm},
  // 0.65 keeps a hidden row's text at 4.5:1 (M31: 0.45 was 2.74).
  excluded: {opacity: 0.65},
  pct: {minWidth: 40, alignItems: 'center'},
  figuresBelow: {justifyContent: 'flex-end', marginTop: 4},
});
