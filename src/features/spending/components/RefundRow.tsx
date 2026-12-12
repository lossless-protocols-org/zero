import {View} from 'react-native';
import React, {useCallback} from 'react';
import type {TFunction} from 'i18next';
import {displayCategoryName} from '../../../i18n/displayNames';
import type {ThemeColors} from '../../../ui/hooks/useThemeColors';
import {SwipeableRow} from '../../../ui/atoms/SwipeableRow';
import {Row, rowCardGap} from '../../../ui/molecules/Row';
import {navigate} from '../../../platform/navigationUtils';
import type {RefundListItemRow} from '../listRows';

interface RefundRowProps {
  refund: RefundListItemRow;
  colors: ThemeColors;
  onDelete: (id: string) => void;
  openSwipeableRef: React.RefObject<{close: () => void} | null>;
  edgeToEdge: boolean;
  dayLabel: string;
  /** From the list, once (as ExpenseRow). */
  t: TFunction;
  formatAmount: (amount: number) => string;
}

/** Re-render only when what the row shows changed (as ExpenseRow: rows are new objects after each refetch). */
const sameProps = (a: RefundRowProps, b: RefundRowProps): boolean =>
  (a.refund === b.refund ||
    (a.refund.id === b.refund.id &&
      a.refund.expenseId === b.refund.expenseId &&
      a.refund.title === b.refund.title &&
      a.refund.amount === b.refund.amount &&
      a.refund.note === b.refund.note &&
      a.refund.category?.name === b.refund.category?.name &&
      a.refund.category?.color === b.refund.category?.color)) &&
  a.colors === b.colors &&
  a.onDelete === b.onDelete &&
  a.openSwipeableRef === b.openSwipeableRef &&
  a.edgeToEdge === b.edgeToEdge &&
  a.dayLabel === b.dayLabel &&
  a.t === b.t &&
  a.formatAmount === b.formatAmount;

/** Money that came back: the expense's title and category, the amount back, the refund's day. */
export const RefundRow: React.FC<RefundRowProps> = React.memo(
  ({refund, colors, onDelete, openSwipeableRef, edgeToEdge, dayLabel, t, formatAmount}) => {
    // A list row carries the signed spend amount (negative); the refund itself is positive.
    const back = formatAmount(-refund.amount);
    const categoryName = refund.category?.name ? displayCategoryName(refund.category.name, t) : undefined;

    const handleEdit = useCallback(() => {
      navigate('RefundScreen', {expenseId: refund.expenseId, refundId: refund.id});
    }, [refund.expenseId, refund.id]);
    const handleDelete = useCallback(() => {
      onDelete(refund.id);
    }, [onDelete, refund.id]);

    return (
      <View style={rowCardGap}>
        <SwipeableRow
          rowKey={refund.id}
          onPress={handleEdit}
          onEdit={handleEdit}
          onDelete={handleDelete}
          // R3: the menu names the refund it acts on ("Zepto · ₹40 · 14 Nov").
          menuTitle={[refund.title || categoryName, back, dayLabel].filter(Boolean).join(' · ')}
          accessibilityLabel={t('refund.rowLabel', {title: refund.title, amount: back, date: dayLabel})}
          colors={colors}
          openSwipeableRef={openSwipeableRef}
          edgeToEdge={edgeToEdge}>
          <Row
            container="card"
            gapBelow={false}
            accessible={false}
            icon="undo-2"
            tint={refund.category?.color || colors.positive}
            title={refund.title}
            subtitle={[t('refund.label'), categoryName, refund.note, dayLabel].filter(Boolean).join(' · ')}
            amount={t('refund.back', {amount: back})}
            amountColor={colors.positive}
          />
        </SwipeableRow>
      </View>
    );
  },
  sameProps,
);
