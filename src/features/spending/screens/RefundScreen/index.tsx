import React, {useState} from 'react';
import {RowTile} from '../../../../ui/molecules/Row';
import {StyleSheet, View} from 'react-native';
import {useRoute} from '@react-navigation/native';
import type {RouteProp} from '@react-navigation/native';
import {useTranslation} from 'react-i18next';
import {toDayKey} from '../../../../domain/dates';
import {DEFAULT_MONTH_START_DAY, periodFor, periodKeyOf} from '../../../../domain/period';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Amount} from '../../../../ui/atoms/Amount';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {RecordGate} from '../../../../ui/molecules/RecordGate';
import {EntryLine} from '../../../../ui/molecules/EntryLine';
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
import {useDiscardGuard} from '../../../../ui/hooks/useDiscardGuard';
import {useAccountNames} from '../../hooks/useAccountNames';

/** "Got money back" on one expense, or an edit of one of its refunds (board a-refund). */
const RefundForm: React.FC<{expense: ExpenseWithCategory; refundId?: string}> = ({expense, refundId}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const [showDatePicker, setShowDatePicker] = useState(false);
  const form = useRefundForm(expense, refundId);
  // F143 (A4): Back asks before dropping a change; ready once the refund is read or the remainder prefilled.
  useDiscardGuard(
    [form.amount, form.date, form.note, form.account.chosen],
    form.loaded && (refundId !== undefined || form.remainder <= 0 || form.amount !== ''),
  );
  const backTo = form.account.selected ? displayAccountName(form.account.selected.name, t) : '';
  const categoryName = expense.category ? displayCategoryName(expense.category.name, t) : '';
  // The card describes the expense as it was paid, never the account the money goes back to (I-451). Pro only,
  // as the account names are.
  const accountNames = useAccountNames();
  const paidFrom = expense.accountId ? (accountNames.get(expense.accountId) ?? '') : '';
  const expenseDay = formatDisplayDate(expense.date, 'dayMonth');
  // The refund's month as the user's months are cut: its name from the 1st, else its days ("20 Nov – 19 Dec").
  const monthStartDay = useMonthStartDay();
  const refundMonth = periodKeyOf(toDayKey(form.date), monthStartDay);
  // A month of another year carries its year ("December 2025"), or it reads as this year's (B148).
  const monthName =
    monthStartDay === DEFAULT_MONTH_START_DAY && Number(refundMonth.slice(0, 4)) === new Date().getFullYear()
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

  if (form.unreadable) {
    // B105: said, with the way back, as a record that cannot be read is everywhere else.
    return <RecordGate state={{status: form.unreadable}}>{() => <PrimaryView colors={colors} />}</RecordGate>;
  }
  return (
    <PrimaryView colors={colors}>
      <AppBar
        variant="form"
        title={form.editing ? t('refund.editTitle') : t('refund.addTitle')}
        leading="back"
        onLeading={() => goBack()}
      />
      <FormScroll
        footer={
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={form.editing ? t('common.update') : t('refund.save')}
            disabled={!form.isValid || form.saving}
          />
        }>
        {/* The expense it comes back on, as its row reads in the list. */}
        <View
          accessible
          accessibilityLabel={[expense.title, categoryName, expenseDay, paidFrom, formatAmount(expense.amount)]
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
          {/* C3: the Row's one tile (B1 §E), as on every category row. */}
          <View style={gs.mr10}>
            <RowTile dynamicIcon={expense.category?.icon || 'circle-dot'} tint={expense.category?.color} />
          </View>
          <View style={[gs.flex1, gs.gap2]}>
            <PrimaryText weight="medium" numberOfLines={1}>
              {expense.title}
            </PrimaryText>
            <PrimaryText token="meta" color={colors.secondaryText} numberOfLines={1}>
              {[categoryName, expenseDay, paidFrom].filter(Boolean).join(' · ')}
            </PrimaryText>
          </View>
          <Amount style={gs.ml10}>{formatAmount(expense.amount)}</Amount>
        </View>

        <PrimaryText token="meta" color={colors.secondaryText} style={[gs.mb5, gs.mt15]}>
          {form.loaded ? t('refund.amountUpTo', {amount: formatAmount(form.remainder)}) : t('refund.amountLabel')}
        </PrimaryText>
        <AmountInput
          value={form.amount}
          onChangeText={form.setAmount}
          onBlur={form.onAmountBlur}
          returnKeyType="done"
          accessibilityLabel={t('refund.amountLabel')}
          // A new refund starts at what is left (F3): typing replaces it.
          selectTextOnFocus
          // Over what is left, below the minimum: in the field's own error line (X9).
          error={form.amountErrors.length > 0 ? form.amountErrors.join('\n') : undefined}
          style={form.amountErrors.length > 0 ? gs.mb10 : gs.mb15}
        />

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

        {/* A note is no longer asked for (board a-refund); an old one stays editable, also while it is
          empty mid-edit (B145). */}
        {form.hadNote ? (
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

        {/* P5-F3, P5-T6: the after line is the form's one help line. That a refund stays tied to
          its expense (the row above names it) is said to a screen reader only. */}
        {after ? (
          <View
            accessible
            accessibilityLabel={[after, t('refund.tiedTo', {title: expense.title})].join(' ')}
            style={[gs.rounded12, styles.card, {backgroundColor: colors.containerColor}]}>
            <PrimaryText token="meta">{after}</PrimaryText>
          </View>
        ) : null}

        <View style={styles.footnote}>
          <HintDisclosure id="refund.beforeRecord" text={t('refund.beforeRecord')} />
        </View>
        {form.editing ? (
          // F25: Delete last, after a gap, in `danger` text.
          <View style={gs.mt24}>
            <PrimaryButton
              onPress={() => logRejection(form.remove())}
              colors={colors}
              buttonTitle={t('refund.delete')}
              variant="dangerText"
            />
          </View>
        ) : null}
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
  footnote: {marginTop: 12},
});
