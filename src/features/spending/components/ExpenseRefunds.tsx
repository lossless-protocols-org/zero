import React, {memo, useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {ListSection} from '../../../ui/molecules/ListSection';
import {Row} from '../../../ui/molecules/Row';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useExpenseRefunds} from '../hooks/useExpenseRefunds';
import {useUndo} from '../../../ui/context/UndoContext';
import {navigate} from '../../../platform/navigationUtils';
import {formatDisplayDate} from '../../../platform/dateFormat';
import {netSpent, refundableRemainder} from '../../../domain/periodMath';
import {gs} from '../../../ui/globalStyles';

/**
 * The money that came back on an expense, inside its edit screen (R12: a
 * refund belongs to its expense), as the group "Refunds" at the form's end
 * (F16). Each refund row opens it for editing; the "Got money back" row
 * stays while anything is left to come back.
 */
const ExpenseRefundsComponent: React.FC<{
  expenseId: string;
  expenseAmount: number;
  /** What the expense is called (its title, else its category): a refund is read as "Refund on" it (ADD-2). */
  expenseName: string;
}> = ({expenseId, expenseAmount, expenseName}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const read = useExpenseRefunds(expenseId);
  // A refund deleted from its own screen waits behind the undo strip (R5): this list leaves it out meanwhile.
  const {hidden} = useUndo();
  const refunds = useMemo(() => read.filter(refund => !hidden.has(refund.id)), [read, hidden]);
  const remainder = refundableRemainder(expenseAmount, netSpent(refunds, []));

  // F16: a grouped list at the form's end, each refund a row, then "Got money back ›" while any is left.
  return (
    <ListSection title={t('refund.section')} style={gs.mt24}>
      {refunds.map(refund => (
        <Row
          key={refund.id}
          icon="undo-2"
          tint={colors.positive}
          title={[formatDisplayDate(refund.date, 'dayMonth'), refund.note].filter(Boolean).join(' · ')}
          amount={t('refund.back', {amount: formatAmount(refund.amount)})}
          amountColor={colors.positive}
          onPress={() => navigate('RefundScreen', {expenseId, refundId: refund.id})}
          accessibilityLabel={t(refund.note ? 'refund.rowLabelNote' : 'refund.rowLabel', {
            title: expenseName,
            note: refund.note,
            amount: formatAmount(refund.amount),
            date: formatDisplayDate(refund.date, 'dayMonth'),
          })}
        />
      ))}
      {remainder > 0 ? (
        <Row
          icon="plus"
          title={t('refund.gotMoneyBack')}
          onPress={() => navigate('RefundScreen', {expenseId})}
          accessibilityLabel={t('refund.gotMoneyBack')}
        />
      ) : (
        <Row icon="check" title={t('refund.fullyRefunded')} />
      )}
    </ListSection>
  );
};

export const ExpenseRefunds = memo(ExpenseRefundsComponent);
