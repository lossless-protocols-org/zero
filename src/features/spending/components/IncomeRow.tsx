import {TouchableOpacity, View} from 'react-native';
import React, {useCallback} from 'react';
import type {TFunction} from 'i18next';
import type {ThemeColors} from '../../../ui/hooks/useThemeColors';
import {Icon} from '../../../ui/atoms/Icons';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Amount} from '../../../ui/atoms/Amount';
import {hexToRgba} from '../../../ui/colorUtils';
import {displayCategoryName} from '../../../i18n/displayNames';
import {gs} from '../../../ui/globalStyles';
import type {IncomeListItemRow} from '../listRows';

interface IncomeRowProps {
  income: IncomeListItemRow;
  colors: ThemeColors;
  onOpen: (income: IncomeListItemRow) => void;
  edgeToEdge: boolean;
  dayLabel: string;
  /** Whether a row a recurring rule made shows the repeat mark (Pro, P9). */
  showRepeat: boolean;
  /** From the list, once (as ExpenseRow). */
  t: TFunction;
  formatAmount: (amount: number) => string;
  /** Pro: the account it came into, last on the second line. Absent without Pro. */
  accountName?: string;
}

/**
 * Money in on Home (round three, the thesis; board a-home): its title, "Money in · category · account",
 * and what came in, in green with a plus sign. A tap opens it; it is deleted
 * from its own screen, as it was on the Money tab, so it has no swipe.
 */
export const IncomeRow: React.FC<IncomeRowProps> = React.memo(
  ({income, colors, onOpen, edgeToEdge, dayLabel, showRepeat, t, formatAmount, accountName}) => {
    const amount = formatAmount(income.received);
    const categoryName = income.category ? displayCategoryName(income.category.name, t) : '';
    const tint = income.category?.color || colors.accentGreen;
    const open = useCallback(() => onOpen(income), [onOpen, income]);
    return (
      <View style={[gs.mb5, edgeToEdge && gs.mx16]}>
        <TouchableOpacity
          onPress={open}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t('money.rowLabel', {title: income.title, amount, date: dayLabel})}
          testID={`income-row-${income.id}`}
          style={[gs.rounded12, gs.rowBetweenCenter, gs.px14, gs.py10, {backgroundColor: colors.containerColor}]}>
          <View style={[gs.rowCenter, gs.flex1]}>
            <View style={[gs.size36, gs.center, gs.rounded10, gs.mr10, {backgroundColor: hexToRgba(tint, 0.094)}]}>
              <Icon dynamicName={income.category?.icon || 'coins'} size={18} color={tint} />
            </View>
            <View style={[gs.flex1, gs.gap2]}>
              <View style={[gs.rowCenter, gs.gap6]}>
                <PrimaryText weight="medium" numberOfLines={1} style={gs.flexShrink}>
                  {income.title}
                </PrimaryText>
                {showRepeat && income.recurringId ? (
                  <Icon name="repeat" size={12} color={colors.secondaryText} />
                ) : null}
              </View>
              <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1}>
                {[t('money.received'), income.title === categoryName ? '' : categoryName, accountName]
                  .filter(Boolean)
                  .join(' · ')}
              </PrimaryText>
            </View>
          </View>
          <View style={gs.ml10}>
            <Amount color={colors.accentGreen}>{t('money.inAmount', {amount})}</Amount>
          </View>
        </TouchableOpacity>
      </View>
    );
  },
);
