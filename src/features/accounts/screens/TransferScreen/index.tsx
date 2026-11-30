import React, {useState} from 'react';
import {TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {ParseKeys} from 'i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {Icon} from '../../../../ui/atoms/Icons';
import {ChoiceChips} from '../../../../ui/molecules/ChoiceChips';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {displayAccountName} from '../../../../i18n/displayNames';
import {expenseDescriptionSchema} from '../../../../i18n/validationSchema';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import type {HomeStackParamList} from '../../../../navigation/types';
import {MOVE_REPEATS, nextRepeatOf, useTransferForm, type MoveEnd, type MoveRepeat} from '../../hooks/useTransferForm';
import {todayIsoDay} from '../../../../domain/dates';
import {standingWords} from '../../../../ui/accountWords';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {gs} from '../../../../ui/globalStyles';

const REPEAT_LABEL: Record<MoveRepeat, ParseKeys> = {
  never: 'accounts.repeatNever',
  weekly: 'accounts.repeatWeek',
  monthly: 'accounts.repeatMonth',
  yearly: 'accounts.repeatYear',
};

/** A label on the left and its value on the right, tapped to change (the `line` rows of board a-move). */
const PickLine: React.FC<{label: string; value: string; onPress?: () => void}> = ({label, value, onPress}) => {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={[label, value].join(', ')}
      style={[gs.rowBetweenCenter, gs.h45, gs.mt10, gs.gap10]}>
      <PrimaryText size={14} weight="medium">
        {label}
      </PrimaryText>
      <View style={[gs.rowCenter, gs.gap8, gs.flexShrink]}>
        <PrimaryText size={14} weight="medium" numberOfLines={1} style={gs.flexShrink}>
          {value}
        </PrimaryText>
        {onPress ? <Icon name="chevron-right" size={16} color={colors.secondaryText} /> : null}
      </View>
    </TouchableOpacity>
  );
};

/**
 * Move money (boards a-move, a-paybill, a-lend): From and To, the amount,
 * the day, a note, Repeat for a move between two accounts, and what both
 * balances will be after it. Saving, cash from the ATM, a card bill, an EMI,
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
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [repeatOpen, setRepeatOpen] = useState(false);

  const nameOf = (end: MoveEnd | undefined) => (end ? displayAccountName(end.name, t) : '');
  const standing = (end: MoveEnd | undefined, balance: number) =>
    end ? standingWords(formatAmount, end.side, balance, t) : '';
  const endLine = (end: MoveEnd | undefined) => (end ? [nameOf(end), standing(end, end.balance)].join(' · ') : '');
  const moved = (balance: number, sign: 1 | -1) =>
    fromMoneyUnits(toMoneyUnits(balance) + sign * toMoneyUnits(form.value ?? 0));
  // An edit's amount is already in both balances, so "after" would count it twice.
  const after =
    form.from && form.to && form.value !== null && !form.isEditing
      ? t('accounts.afterThis', {
          from: nameOf(form.from),
          fromAfter: standing(form.from, moved(form.from.balance, -1)),
          to: nameOf(form.to),
          toAfter: standing(form.to, moved(form.to.balance, 1)),
        })
      : '';
  // A loan (also a person added with Pro) is not a card: no "on the card" words for it (DEBT-5).
  const footnote =
    form.from?.kind === 'person' || form.to?.kind === 'person'
      ? t('accounts.moveFootPerson')
      : form.from?.loan || form.to?.loan
        ? t('accounts.moveFootLoan')
        : form.to?.side === 'owed'
          ? t('accounts.moveFootCard')
          : t('accounts.moveFoot');

  return (
    <PrimaryView colors={colors}>
      <FormScroll>
        <View style={[gs.mb10, gs.mt20]}>
          <AppHeader
            onPress={goBack}
            colors={colors}
            text={form.isEditing ? t('accounts.editTransferTitle') : t('accounts.transferTitle')}
          />
        </View>

        {form.missing ? (
          <PrimaryText size={14} color={colors.secondaryText} style={gs.mb15}>
            {t('common.recordMissing')}
          </PrimaryText>
        ) : null}

        <PickLine label={t('accounts.fromLabel')} value={endLine(form.from)} onPress={form.pickFrom} />
        <PickLine label={t('accounts.toLabel')} value={endLine(form.to)} onPress={form.pickTo} />
        {form.sameEnd ? (
          <PrimaryText size={12} color={colors.accentRed} style={gs.mt6}>
            {t('accounts.sameAccount')}
          </PrimaryText>
        ) : null}
        {form.twoPeople ? (
          <PrimaryText size={12} color={colors.accentRed} style={gs.mt6}>
            {t('accounts.twoPeople')}
          </PrimaryText>
        ) : null}

        <PrimaryText size={12} color={colors.secondaryText} style={[gs.mt15, gs.mb5]}>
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
          <PrimaryText key={message} size={12} color={colors.accentRed} style={gs.mb10}>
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
            <PickLine
              label={t('accounts.repeatLabel')}
              value={t(REPEAT_LABEL[form.repeat])}
              onPress={() => setRepeatOpen(open => !open)}
            />
            {repeatOpen ? (
              <ChoiceChips
                choices={MOVE_REPEATS.map(key => ({key, label: t(REPEAT_LABEL[key])}))}
                value={form.repeat}
                onChange={form.setRepeat}
              />
            ) : null}
            {form.repeat !== 'never' ? (
              <PrimaryText size={11} color={colors.secondaryText} style={gs.px3}>
                {t('accounts.repeatNext', {
                  date: formatDisplayDate(nextRepeatOf(form.day, form.repeat, todayIsoDay()), 'dayMonth'),
                })}
              </PrimaryText>
            ) : null}
          </>
        ) : null}

        <View
          accessibilityLiveRegion="polite"
          style={[gs.rounded12, gs.px14, gs.py12, gs.mt10, {backgroundColor: colors.containerColor}]}>
          {after ? (
            <PrimaryText size={11} style={gs.mb5}>
              {after}
            </PrimaryText>
          ) : null}
          <PrimaryText size={11} color={colors.secondaryText}>
            {t('accounts.moveIsMove')}
          </PrimaryText>
        </View>

        <View style={[gs.mt15, gs.gap10]}>
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={form.isEditing ? t('common.update') : t('money.move')}
            disabled={!form.isValid || form.saving}
          />
          {form.isEditing ? (
            <PrimaryButton
              onPress={() => logRejection(form.remove())}
              colors={colors}
              buttonTitle={t('common.delete')}
              variant="ghost"
            />
          ) : null}
        </View>
        <PrimaryText size={11} color={colors.secondaryText} style={[gs.mt10, gs.px3, gs.mb20]}>
          {footnote}
        </PrimaryText>
      </FormScroll>
    </PrimaryView>
  );
};
