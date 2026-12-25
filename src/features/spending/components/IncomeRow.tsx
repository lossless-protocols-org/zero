import {View} from 'react-native';
import React, {useCallback} from 'react';
import type {TFunction} from 'i18next';
import type {ThemeColors} from '../../../ui/hooks/useThemeColors';
import {Icon} from '../../../ui/atoms/Icons';
import {Row, rowCardGap} from '../../../ui/molecules/Row';
import {SwipeableRow} from '../../../ui/atoms/SwipeableRow';
import {displayCategoryName} from '../../../i18n/displayNames';
import type {IncomeListItemRow} from '../listRows';

interface IncomeRowProps {
  income: IncomeListItemRow;
  colors: ThemeColors;
  onOpen: (income: IncomeListItemRow) => void;
  /** Swipe left (owner ruling B6): the list's delete, behind the undo strip. */
  onDelete: (incomeId: string) => void;
  openSwipeableRef: React.RefObject<{close: () => void} | null>;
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
 * and what came in, in green with a plus sign. A tap opens it; a swipe offers
 * Edit and Delete like a spent row (owner ruling B6).
 */
export const IncomeRow: React.FC<IncomeRowProps> = React.memo(
  ({
    income,
    colors,
    onOpen,
    onDelete,
    openSwipeableRef,
    edgeToEdge,
    dayLabel,
    showRepeat,
    t,
    formatAmount,
    accountName,
  }) => {
    const amount = formatAmount(income.received);
    const categoryName = income.category ? displayCategoryName(income.category.name, t) : '';
    const tint = income.category?.color || colors.positive;
    const open = useCallback(() => onOpen(income), [onOpen, income]);
    const remove = useCallback(() => onDelete(income.id), [onDelete, income.id]);
    return (
      <View style={rowCardGap}>
        <SwipeableRow
          rowKey={income.id}
          onPress={open}
          onEdit={open}
          onDelete={remove}
          // R3: the menu names the entry it acts on ("November pay · +₹50,000 · 3 Nov").
          menuTitle={[income.title, t('money.inAmount', {amount}), dayLabel].filter(Boolean).join(' · ')}
          accessibilityLabel={t('money.rowLabel', {title: income.title, amount, date: dayLabel})}
          colors={colors}
          openSwipeableRef={openSwipeableRef}
          edgeToEdge={edgeToEdge}>
          <Row
            container="card"
            gapBelow={false}
            accessible={false}
            testID={`income-row-${income.id}`}
            chevron={false}
            dynamicIcon={income.category?.icon || 'coins'}
            tint={tint}
            title={income.title}
            titleAccessory={
              showRepeat && income.recurringId ? (
                <Icon name="repeat" size={12} color={colors.secondaryText} />
              ) : undefined
            }
            subtitle={[t('money.received'), income.title === categoryName ? '' : categoryName, accountName]
              .filter(Boolean)
              .join(' · ')}
            amount={t('money.inAmount', {amount})}
            amountColor={colors.positive}
          />
        </SwipeableRow>
      </View>
    );
  },
);
