import React, {useCallback, useMemo} from 'react';
import {StyleSheet, TouchableOpacity, View, useWindowDimensions, type AccessibilityActionEvent} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {Amount} from '../atoms/Amount';
import {Icon} from '../atoms/Icons';
import {Hatch} from '../atoms/Hatch';
import {useThemeColors} from '../hooks/useThemeColors';
import {useFormatAmount} from '../hooks/useFormatAmount';
import {gs} from '../globalStyles';

interface BudgetMeterProps {
  /** The month against its budget (domain/budgetMath.budgetStatus); only what the meter draws. */
  status: {
    amount: number;
    exceeded: boolean;
    over: number;
    /** Spent, as 0–100 of the budget. */
    fill: number;
    /** Bills still due, as 0–100 of the budget, never past its end. */
    billsFill: number;
    billsStillDue: number;
    free: number;
    dailyLeft: number;
  };
  /** A past (or future) month has no "today". */
  isCurrentMonth: boolean;
  /** Opens the list of what is coming up. */
  onBillsPress: () => void;
}

/** Below these shares of the budget a part is too thin for its label, which then goes under the meter. */
const FREE_LABEL_MIN = 34;
const SPENT_LABEL_MIN = 20;
/** From this system text size on, no label fits inside a part: all of them go under the meter. */
const LARGE_TEXT_SCALE = 1.3;

const BILLS_HIT_SLOP = {top: 12, bottom: 12, left: 12, right: 12};

/**
 * Home's budget card (ZERO_3.0_TO_FIX_APPROVED A5): the card is the budget,
 * divided in proportion from the start edge: spent (pale), free (green, with
 * the card's largest figure) and bills still due (striped). One line under
 * it: what is left today, and the bills, which open Coming up.
 *
 * One element for a screen reader, read as one sentence; the bills link is
 * its action, and stays a button of its own where the platform reaches it.
 */
export const BudgetMeter = React.memo(({status, isCurrentMonth, onBillsPress}: BudgetMeterProps) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const {fontScale} = useWindowDimensions();
  const {amount, exceeded, over, fill, billsFill, billsStillDue, free, dailyLeft} = status;

  const hasBills = billsStillDue > 0;
  // Over budget the whole meter is the spent part: nothing is free, and no room is left to show bills in.
  const spentShare = exceeded ? 100 : fill;
  const billsShare = exceeded ? 0 : billsFill;
  const freeShare = exceeded ? 0 : Math.max(100 - fill - billsFill, 0);

  const largeText = fontScale >= LARGE_TEXT_SCALE;
  // The card's big figure: what is free, or how far over. Inside its part when that is wide enough.
  const figure = formatAmount(exceeded ? over : free);
  // A past month under budget has nothing left to spend: "Under budget", neutral, under the meter (H7).
  const pastUnder = !isCurrentMonth && !exceeded;
  const figureLabel = t(exceeded ? 'home.meterOver' : pastUnder ? 'home.meterUnder' : 'home.meterLeft');
  const figureInside = !largeText && !pastUnder && (exceeded || freeShare >= FREE_LABEL_MIN);
  const spentLabelInside = !largeText && !exceeded && spentShare >= SPENT_LABEL_MIN;
  // F58: a part too thin for "Spent" (or large text) still says it, under the meter at its edge.
  const spentLabelBelow = !spentLabelInside && !exceeded && spentShare > 0;
  const labelsInside = figureInside || spentLabelInside;

  // Whole units, as the daily line always was; a share that rounds to nothing is used up.
  const todayLeft = Math.round(dailyLeft);
  const todayUsedUp = todayLeft <= 0;
  const todaySentence = !isCurrentMonth
    ? ''
    : todayLeft < 0
      ? t('home.amountOverToday', {amount: formatAmount(-todayLeft)})
      : t('home.amountLeftToday', {amount: formatAmount(todayLeft)});
  // F103 (owner ruling C27): one wording, "₹X left today", with money left and used up alike.
  const todayText = todaySentence;
  const billsText = formatAmount(billsStillDue);

  // Separate facts joined for a screen reader, each a whole sentence part of its own.
  const label = [
    t(exceeded ? 'home.meterOverOf' : pastUnder ? 'home.meterUnderOf' : 'home.meterLeftOf', {
      amount: figure,
      budget: formatAmount(amount),
    }),
    todaySentence,
    hasBills ? t('home.meterHeldForBills', {amount: billsText}) : '',
  ]
    .filter(Boolean)
    .join(', ');
  const actions = useMemo(() => (hasBills ? [{name: 'bills', label: t('home.meterOpenBills')}] : []), [hasBills, t]);
  const onAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === 'bills') {
        onBillsPress();
      }
    },
    [onBillsPress],
  );

  const figureBlock = (color: string) => (
    <View style={[gs.px10, gs.py8, gs.flex1, gs.justifyCenter]}>
      <PrimaryText token="micro" color={color} numberOfLines={1}>
        {figureLabel}
      </PrimaryText>
      <Amount token="barTitle" weight="bold" color={color}>
        {figure}
      </Amount>
    </View>
  );

  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityActions={actions}
      onAccessibilityAction={onAction}
      testID="budget-meter"
      style={gs.mt6}>
      <View style={[gs.row, gs.rounded12, gs.overflowHidden, labelsInside ? styles.meter : styles.meterBare]}>
        {spentShare > 0 ? (
          <View
            testID="budget-meter-spent"
            style={{flex: spentShare, backgroundColor: exceeded ? colors.attention : colors.secondaryAccent}}>
            {exceeded && figureInside ? figureBlock(colors.onInk) : null}
            {spentLabelInside ? (
              <View style={[gs.px10, gs.py8, gs.flex1, gs.justifyCenter]}>
                <PrimaryText token="micro" color={colors.secondaryText} numberOfLines={1}>
                  {t('home.meterSpent')}
                </PrimaryText>
              </View>
            ) : null}
          </View>
        ) : null}
        {freeShare > 0 ? (
          <View testID="budget-meter-free" style={{flex: freeShare, backgroundColor: colors.positiveFill}}>
            {figureInside ? figureBlock(colors.onPositiveFill) : null}
          </View>
        ) : null}
        {billsShare > 0 ? (
          <View
            testID="budget-meter-bills"
            style={[gs.overflowHidden, {flex: billsShare, backgroundColor: colors.secondaryAccent}]}>
            <Hatch color={colors.positive} opacity={0.5} />
          </View>
        ) : null}
      </View>

      {spentLabelBelow ? (
        <View style={[gs.mt6, gs.px3]}>
          <PrimaryText token="micro" color={colors.secondaryText}>
            {t('home.meterSpent')}
          </PrimaryText>
        </View>
      ) : null}

      {/* The big figure when its part is too thin for it, or the system text too large. */}
      {figureInside ? null : (
        <View style={[gs.rowBetweenCenter, gs.gap8, gs.mt6, gs.px3]}>
          <PrimaryText token="meta" weight="semibold" color={colors.secondaryText}>
            {figureLabel}
          </PrimaryText>
          <Amount
            token="barTitle"
            weight="bold"
            color={exceeded ? colors.attention : pastUnder ? colors.secondaryText : colors.positive}>
            {figure}
          </Amount>
        </View>
      )}

      {todayText || hasBills ? (
        <View
          style={[
            gs.row,
            gs.wrap,
            gs.itemsCenter,
            todayText ? gs.justifyBetween : gs.justifyEnd,
            gs.gap8,
            gs.mt6,
            gs.px3,
          ]}>
          {todayText ? (
            <Amount token="meta" color={todayUsedUp ? colors.attention : colors.primaryText}>
              {todayText}
            </Amount>
          ) : null}
          {hasBills ? (
            <TouchableOpacity
              onPress={onBillsPress}
              activeOpacity={0.6}
              hitSlop={BILLS_HIT_SLOP}
              accessibilityRole="button"
              accessibilityHint={t('home.meterOpenBills')}
              // 48 to touch: the row is only as tall as the link, so Android clipped the slop's height.
              style={[gs.rowCenter, gs.gap2, gs.flexShrink, gs.minH48]}>
              <Amount token="meta" weight="medium" color={colors.secondaryText}>
                {t('home.meterBillsDue', {amount: billsText})}
              </Amount>
              <Icon name="chevron-right" size={12} color={colors.secondaryText} />
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  // Tall enough for a label and the figure; grows with them.
  meter: {minHeight: 60},
  // No label inside: a plain proportion bar.
  meterBare: {height: 14},
});
