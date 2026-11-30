import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {useRoute} from '@react-navigation/native';
import type {RouteProp} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';
import {toDayKey} from '../../../../domain/dates';
import {DEFAULT_MONTH_START_DAY, periodFor, periodKeyOf} from '../../../../domain/period';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Amount} from '../../../../ui/atoms/Amount';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {RecordGate} from '../../../../ui/molecules/RecordGate';
import {EntryLine} from '../../../../ui/molecules/EntryLine';
import {Icon} from '../../../../ui/atoms/Icons';
import {displayAccountName, displayCategoryName} from '../../../../i18n/displayNames';
import {formatDisplayDate, formatMonthLabel, getMonthNames} from '../../../../platform/dateFormat';
import {useMonthStartDay} from '../../../../ui/hooks/useMonthStartDay';
import {useRecord} from '../../../../ui/hooks/useRecord';
import {useRefundForm} from '../../hooks/useRefundForm';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {getExpenseById} from '../../../../data/services/expenseService';
import type {ExpenseWithCategory} from '../../../../domain/types';
import {expenseDescriptionSchema} from '../../../../i18n/validationSchema';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {gs} from '../../../../ui/globalStyles';
import type {HomeStackParamList} from '../../../../navigation/types';

/** "Got money back" on one expense, or an edit of one of its refunds (board a-refund). */
const RefundForm: React.FC<{expense: ExpenseWithCategory; refundId?: string}> = ({expense, refundId}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const [showDatePicker, setShowDatePicker] = useState(false);
  const form = useRefundForm(expense, refundId);
  const backTo = form.account.selected ? displayAccountName(form.account.selected.name, t) : '';
  const categoryName = expense.category ? displayCategoryName(expense.category.name, t) : '';
  const expenseDay = formatDisplayDate(expense.date, 'dayMonth');
  // The refund's month as the user's months are cut: its name from the 1st, else its days ("20 Nov – 19 Dec").
  const monthStartDay = useMonthStartDay();
  const refundMonth = periodKeyOf(toDayKey(form.date), monthStartDay);
  const monthName =
    monthStartDay === DEFAULT_MONTH_START_DAY
      ? (getMonthNames()[Number(refundMonth.slice(5, 7)) - 1] ?? '')
      : formatMonthLabel(periodFor(refundMonth, monthStartDay));

  // What changes once it is saved: the category's month (the refund's own month), and the account.
  const after =
    form.value === null
      ? ''
      : [
          categoryName
            ? t('refund.afterCategory', {
                category: categoryName,
                month: monthName,
                amount: formatAmount(form.value),
              })
            : '',
          form.balanceAfter === null || !backTo
            ? ''
            : form.balanceAfter < 0
              ? t('refund.afterAccountOwe', {account: backTo, amount: formatAmount(-form.balanceAfter)})
              : t('refund.afterAccount', {account: backTo, amount: formatAmount(form.balanceAfter)}),
        ]
          .filter(Boolean)
          .join(' ');

  return (
    <PrimaryView colors={colors}>
      <FormScroll>
        <View style={[gs.mb20, gs.mt20]}>
          <AppHeader
            onPress={() => goBack()}
            colors={colors}
            text={form.editing ? t('refund.editTitle') : t('refund.addTitle')}
          />
        </View>

        {/* The expense it comes back on, as its row reads in the list. */}
        <View
          accessible
          accessibilityLabel={[expense.title, categoryName, expenseDay, backTo, formatAmount(expense.amount)]
            .filter(Boolean)
            .join(', ')}
          style={[
            gs.rowCenter,
            gs.rounded12,
            gs.px14,
            gs.py10,
            styles.expense,
            {backgroundColor: colors.containerColor},
          ]}>
          <View style={[gs.size36, gs.center, gs.rounded10, gs.mr10, {backgroundColor: colors.iconContainer}]}>
            <Icon
              dynamicName={expense.category?.icon || 'circle-dot'}
              size={18}
              color={expense.category?.color || colors.secondaryText}
            />
          </View>
          <View style={[gs.flex1, gs.gap2]}>
            <PrimaryText weight="medium" numberOfLines={1}>
              {expense.title}
            </PrimaryText>
            <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1}>
              {[categoryName, expenseDay, backTo].filter(Boolean).join(' · ')}
            </PrimaryText>
          </View>
          <Amount style={gs.ml10}>{formatAmount(expense.amount)}</Amount>
        </View>

        <PrimaryText size={12} color={colors.secondaryText} style={[gs.mb5, gs.mt15]}>
          {form.loaded ? t('refund.amountUpTo', {amount: formatAmount(form.remainder)}) : t('refund.amountLabel')}
        </PrimaryText>
        <AmountInput
          value={form.amount}
          onChangeText={form.setAmount}
          onBlur={form.onAmountBlur}
          returnKeyType="done"
          accessibilityLabel={t('refund.amountLabel')}
          style={form.amountErrors.length > 0 ? gs.mb5 : gs.mb15}
        />
        {form.amountErrors.map(message => (
          <PrimaryText key={message} size={12} color={colors.accentRed} style={gs.mb10}>
            {message}
          </PrimaryText>
        ))}

        {/* Money comes back on or after the purchase day, and never in the future. */}
        <DatePicker
          setShowDatePicker={setShowDatePicker}
          createdAt={form.date}
          showDatePicker={showDatePicker}
          setCreatedAt={form.setDate}
          label={t('refund.dateFrom', {date: expenseDay})}
          // Start of the purchase day: refund bounds compare days, not times.
          minDate={new Date(`${toDayKey(expense.date)}T00:00:00`)}
          maxDate={new Date()}
        />

        {form.account.shown && form.account.selected ? (
          <EntryLine label={t('refund.backTo')} value={backTo} onPress={form.account.pick} />
        ) : null}

        {/* A note is no longer asked for (board a-refund); an old one stays editable. */}
        {form.editing && form.note ? (
          <CustomInput
            colors={colors}
            input={form.note}
            setInput={form.setNote}
            placeholder={t('refund.notePlaceholder')}
            label={t('refund.noteLabel')}
            schema={expenseDescriptionSchema}
            returnKeyType="done"
          />
        ) : null}

        <View style={[gs.rounded12, styles.card, {backgroundColor: colors.containerColor}]}>
          {after ? (
            <PrimaryText size={11} style={styles.line}>
              {after}
            </PrimaryText>
          ) : null}
          <PrimaryText size={11} color={colors.secondaryText} style={[styles.line, after ? gs.mt4 : undefined]}>
            {t('refund.tiedTo', {title: expense.title})}
          </PrimaryText>
        </View>

        <View style={[gs.mt15, gs.gap10]}>
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={form.editing ? t('common.update') : t('refund.save')}
            disabled={!form.isValid || form.saving}
          />
          {form.editing ? (
            <PrimaryButton
              onPress={() => logRejection(form.remove())}
              colors={colors}
              buttonTitle={t('refund.delete')}
              variant="ghost"
            />
          ) : null}
        </View>
        <PrimaryText size={11} color={colors.secondaryText} style={[gs.mx3, styles.line, styles.footnote]}>
          {t('refund.beforeRecord')}
        </PrimaryText>
      </FormScroll>
    </PrimaryView>
  );
};

export const RefundScreen = () => {
  const {expenseId, refundId} = useRoute<RouteProp<HomeStackParamList, 'RefundScreen'>>().params;
  const state = useRecord(expenseId, getExpenseById);
  return <RecordGate state={state}>{expense => <RefundForm expense={expense} refundId={refundId} />}</RecordGate>;
};

const styles = StyleSheet.create({
  expense: {minHeight: 56},
  card: {marginTop: 12, paddingVertical: 12, paddingHorizontal: 14},
  line: {lineHeight: 15},
  footnote: {marginTop: 12},
});
