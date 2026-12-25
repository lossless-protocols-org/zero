import React, {useState} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {ParseKeys} from 'i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {ChoiceChips} from '../../../../ui/molecules/ChoiceChips';
import {PickerField} from '../../../../ui/molecules/PickerField';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {displayAccountName} from '../../../../i18n/displayNames';
import {expenseDescriptionSchema} from '../../../../i18n/validationSchema';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import type {HomeStackParamList} from '../../../../navigation/types';
import {
  MOVE_REPEATS,
  balanceAfterMove,
  useTransferForm,
  type MoveEnd,
  type MoveRepeat,
} from '../../hooks/useTransferForm';
import {nextRepeatOf} from '../../../../ui/hooks/useRepeat';
import {todayIsoDay} from '../../../../domain/dates';
import {standingWords} from '../../../../ui/accountWords';
import {gs} from '../../../../ui/globalStyles';
import {moveRuleKey} from '../../accountCopy';
import {useDiscardGuard} from '../../../../ui/hooks/useDiscardGuard';

const REPEAT_LABEL: Record<MoveRepeat, ParseKeys> = {
  never: 'accounts.repeatNever',
  weekly: 'accounts.repeatWeek',
  monthly: 'accounts.repeatMonth',
  yearly: 'accounts.repeatYear',
};

/**
 * Move money (boards a-move, a-paybill, a-lend): From and To, the amount,
 * the day, a note, Repeat for a move between two accounts, and what both
 * balances will be after it. Saving, cash from the ATM, a card bill, a loan repayment,
 * lending and borrowing are all this one form; none of them changes net
 * worth, Spent or Money in (thesis F1).
 */
export const TransferScreen = () => {
  const params = useRoute<RouteProp<HomeStackParamList, 'TransferScreen'>>().params;
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const form = useTransferForm(params?.transferId, {
    fromAccountId: params?.fromAccountId,
    toAccountId: params?.toAccountId,
    fromDebtorId: params?.fromDebtorId,
    toDebtorId: params?.toDebtorId,
    amount: params?.amount,
    debtId: params?.debtId,
  });
  // F143 (A4): Back asks before dropping a change; an edit's opening values are the move as read.
  useDiscardGuard([form.from?.key, form.to?.key, form.amount, form.pickerDate, form.note, form.repeat], form.loaded);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [repeatOpen, setRepeatOpen] = useState(false);
  // F5: Move pressed with an end not chosen; the field names it until one is.
  const [endAsked, setEndAsked] = useState(false);
  const endError = (side: 'from' | 'to') =>
    endAsked && form.missingEnd === side ? t(side === 'from' ? 'accounts.pickFrom' : 'accounts.pickTo') : undefined;
  // With a valid amount and only an end missing, Move says which instead of sitting grey.
  const asksForEnd = form.missingEnd !== null && form.value !== null;
  const onMove = () => {
    if (!form.isValid && asksForEnd) {
      setEndAsked(true);
      return;
    }
    logRejection(form.save());
  };

  const nameOf = (end: MoveEnd | undefined) => (end ? displayAccountName(end.name, t) : '');
  const standing = (end: MoveEnd | undefined, balance: number) =>
    end ? standingWords(formatAmount, end.side, balance, t) : '';
  // F24: on an edit the move is already in both balances; balanceAfterMove takes it out first.
  // F156: a move that cannot be made (one end twice, or two people) has no after; its error says why.
  // Phase 4 review: none while it is not known whether a count holds the move (never a guess).
  const after =
    form.from && form.to && form.value !== null && !form.sameEnd && !form.twoPeople && form.afterKnown
      ? // P5-T6: a move changes no total; the after line says so, in place of a sentence of its own.
        t('accounts.afterThisMove', {
          from: nameOf(form.from),
          fromAfter: standing(form.from, balanceAfterMove(form.from, -1, form.value, form.original)),
          to: nameOf(form.to),
          toAfter: standing(form.to, balanceAfterMove(form.to, 1, form.value, form.original)),
        })
      : '';
  // F26, P5-F4: one rule line, by the kinds of the two ends (a loan is not a card, DEBT-5).
  const ruleKey = moveRuleKey(form.from, form.to);

  return (
    <PrimaryView colors={colors}>
      <AppBar
        variant="form"
        title={form.isEditing ? t('accounts.editTransferTitle') : t('accounts.transferTitle')}
        leading="back"
        onLeading={goBack}
      />
      <FormScroll
        footer={
          <PrimaryButton
            onPress={onMove}
            colors={colors}
            buttonTitle={form.isEditing ? t('common.update') : t('money.move')}
            disabled={(!form.isValid && !asksForEnd) || form.saving}
          />
        }>
        {form.missing ? (
          <PrimaryText token="body" color={colors.secondaryText} style={gs.mb15}>
            {t('common.recordMissing')}
          </PrimaryText>
        ) : null}

        <PickerField
          label={t('accounts.fromLabel')}
          value={nameOf(form.from)}
          // A11Y-009: the balance on a line of its own, whole (it broke inside the figure at large text).
          detail={form.from ? standing(form.from, form.from.balance) : undefined}
          onPress={form.pickFrom}
          error={endError('from')}
          style={gs.mt10}
        />
        <PickerField
          label={t('accounts.toLabel')}
          value={nameOf(form.to)}
          detail={form.to ? standing(form.to, form.to.balance) : undefined}
          onPress={form.pickTo}
          error={endError('to')}
          style={gs.mt10}
        />
        {form.sameEnd ? (
          <PrimaryText token="meta" color={colors.error} style={gs.mt6}>
            {t('accounts.sameAccount')}
          </PrimaryText>
        ) : null}
        {form.twoPeople ? (
          <PrimaryText token="meta" color={colors.error} style={gs.mt6}>
            {t('accounts.twoPeople')}
          </PrimaryText>
        ) : null}

        <PrimaryText token="meta" color={colors.secondaryText} style={[gs.mt15, gs.mb5]}>
          {t('transaction.amountLabel')}
        </PrimaryText>
        <AmountInput
          value={form.amount}
          onChangeText={form.setAmount}
          onBlur={form.onAmountBlur}
          returnKeyType="done"
          accessibilityLabel={t('transaction.amountLabel')}
          style={form.amountErrors.length > 0 ? gs.mb5 : gs.mb15}
        />
        {form.amountErrors.map(message => (
          <PrimaryText key={message} token="meta" color={colors.error} style={gs.mb10}>
            {message}
          </PrimaryText>
        ))}

        <DatePicker
          setShowDatePicker={setShowDatePicker}
          createdAt={form.pickerDate}
          showDatePicker={showDatePicker}
          setCreatedAt={form.setPickerDate}
          label={t('transaction.dateLabel')}
          maxDate={new Date()}
        />

        <CustomInput
          colors={colors}
          input={form.note}
          setInput={form.setNote}
          placeholder={t('accounts.notePlaceholder')}
          label={t('accounts.noteWord')}
          schema={expenseDescriptionSchema}
          returnKeyType="done"
        />

        {form.canRepeat ? (
          <>
            <PickerField
              label={t('accounts.repeatLabel')}
              value={t(REPEAT_LABEL[form.repeat])}
              onPress={() => setRepeatOpen(open => !open)}
              style={gs.mt10}
            />
            {repeatOpen ? (
              <ChoiceChips
                choices={MOVE_REPEATS.map(key => ({key, label: t(REPEAT_LABEL[key])}))}
                value={form.repeat}
                onChange={form.setRepeat}
              />
            ) : null}
            {form.repeat !== 'never' ? (
              <PrimaryText token="meta" color={colors.secondaryText} style={gs.px3}>
                {t('accounts.repeatNext', {
                  date: formatDisplayDate(nextRepeatOf(form.day, form.repeat, todayIsoDay()), 'dayMonth'),
                })}
              </PrimaryText>
            ) : null}
          </>
        ) : null}

        {after ? (
          <View
            accessibilityLiveRegion="polite"
            style={[gs.rounded12, gs.px14, gs.py12, gs.mt10, {backgroundColor: colors.containerColor}]}>
            <PrimaryText token="meta">{after}</PrimaryText>
          </View>
        ) : null}
        {/* The pair's rule (a card's interest, a loan's repayment, a person's lend), shown in full
          for the first views of that pair, then behind (i). */}
        {ruleKey ? (
          <View style={gs.mt10}>
            <HintDisclosure key={ruleKey} id={ruleKey} text={t(ruleKey)} />
          </View>
        ) : null}

        {form.isEditing ? (
          // F25: Delete last, after a gap, in `danger` text.
          <View style={gs.mt24}>
            <PrimaryButton
              onPress={() => logRejection(form.remove())}
              colors={colors}
              buttonTitle={t('common.delete')}
              variant="dangerText"
            />
          </View>
        ) : null}
      </FormScroll>
    </PrimaryView>
  );
};
