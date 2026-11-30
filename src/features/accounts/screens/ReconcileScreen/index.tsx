import React, {useState} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {Amount} from '../../../../ui/atoms/Amount';
import {Icon} from '../../../../ui/atoms/Icons';
import {CustomInput} from '../../../../ui/atoms/CustomInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {displayAccountName} from '../../../../i18n/displayNames';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import type {HomeStackParamList} from '../../../../navigation/types';
import type {CheckpointPreview} from '../../../../data/services/checkpointService';
import {useReconcile} from '../../hooks/useReconcile';
import {CHECK_LABEL, signedAmount} from '../../accountCopy';
import {formatBalance} from '../../../../ui/accountWords';
import {classOf} from '../../../../domain/accounts';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {gs} from '../../../../ui/globalStyles';

interface GapWords {
  line: string;
  kept: string;
  hint: string;
}

/**
 * The gap in words (boards a-count, a-value): how far the count is from the
 * record, what zero keeps it as (Unexplained, or value change on a priced
 * account), and what the owner can do about it.
 */
const gapWordsOf = (
  preview: CheckpointPreview,
  value: number,
  priced: boolean,
  date: string,
  later: string | null,
  format: (n: number) => string,
  t: TFunction,
): GapWords => {
  const balance = formatBalance(format, value);
  if (preview.starting) {
    // Its gap is Opening's (thesis Rule 3): the line says how far it is from the record that day.
    const off = fromMoneyUnits(toMoneyUnits(value) - toMoneyUnits(preview.derived));
    const by = format(Math.abs(off));
    const line =
      off === 0
        ? t('accounts.gapMatches')
        : off > 0
          ? t('accounts.gapMoreRecord', {amount: by})
          : t('accounts.gapLessRecord', {amount: by});
    if (later === null) {
      return {line, kept: t('accounts.startingKept', {date, balance}), hint: ''};
    }
    // A later count still stands (IOS-4): the balance from then on is unchanged, and that count
    // finds the record it gave less this one, the gap this count would have had, turned round.
    const gap = signedAmount(format, -off);
    return {
      line,
      kept:
        off === 0
          ? t('accounts.startingBeforeMatches', {date, later})
          : priced
            ? t('accounts.startingBeforeValue', {date, later, gap})
            : t('accounts.startingBefore', {date, later, gap}),
      hint: '',
    };
  }
  const amount = format(Math.abs(preview.gap));
  const gap = signedAmount(format, preview.gap);
  if (preview.gap === 0) {
    return {line: t('accounts.gapMatches'), kept: t('accounts.gapMatchesKept', {date}), hint: ''};
  }
  const line = preview.gap > 0 ? t('accounts.gapMoreRecord', {amount}) : t('accounts.gapLessRecord', {amount});
  if (priced) {
    return {
      line,
      kept:
        preview.gap > 0
          ? t('accounts.valueKeptUp', {gap, date, amount})
          : t('accounts.valueKeptDown', {gap, date, amount}),
      hint: t('accounts.valueHint'),
    };
  }
  return {
    line,
    kept:
      preview.gap > 0
        ? t('accounts.gapKeptMore', {gap, date, balance})
        : t('accounts.gapKeptLess', {gap, date, balance}),
    hint: t('accounts.gapHint', {date}),
  };
};

/**
 * Check balance, Check what you owe, or Update value on a priced account
 * (boards a-count, a-value): what zero says, from the entries; what the
 * owner counts at the end of a day; and the gap, kept in the open under its
 * own name (thesis P3), never spread into Spent or Money in.
 */
export const ReconcileScreen = () => {
  const {accountId} = useRoute<RouteProp<HomeStackParamList, 'ReconcileScreen'>>().params;
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const form = useReconcile(accountId);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const name = form.account ? displayAccountName(form.account.name, t) : '';
  const group = form.account ? classOf(form.account.type) : 'spend';
  const date = formatDisplayDate(form.day, 'dayMonth');
  const later = form.laterCount ? formatDisplayDate(form.laterCount, 'dayMonth') : null;
  const words = form.preview ? gapWordsOf(form.preview, form.value, form.priced, date, later, formatAmount, t) : null;
  const lastDate = form.lastCount ? formatDisplayDate(form.lastCount.date, 'dayMonth') : '';
  const subline = form.priced
    ? form.lastCount
      ? t('accounts.pricedValueAsChecked', {date: lastDate})
      : t('accounts.pricedNeverChecked')
    : form.lastCount
      ? t('accounts.checkedOn', {date: lastDate})
      : t('accounts.neverChecked');
  const derived =
    form.derived === null
      ? ''
      : form.owes && form.derived < 0
        ? t('accounts.youOweAmount', {amount: formatAmount(-form.derived)})
        : formatBalance(formatAmount, form.derived);
  const fieldLabel = form.priced
    ? t('accounts.worthNow')
    : form.owes
      ? t('accounts.checkOwes')
      : t('accounts.whatYouCount');

  return (
    <PrimaryView colors={colors}>
      <FormScroll>
        <View style={[gs.mb10, gs.mt20]}>
          <AppHeader onPress={goBack} colors={colors} text={t(CHECK_LABEL[group])} />
        </View>

        <View style={[gs.rowCenter, gs.h45]} accessible accessibilityLabel={[name, subline].join(', ')}>
          <View style={[gs.size36, gs.center, gs.rounded10, gs.mr10, {backgroundColor: colors.iconContainer}]}>
            <Icon
              dynamicName={form.account?.icon || 'circle-dot'}
              size={18}
              color={form.account?.color || colors.primaryText}
            />
          </View>
          <View style={[gs.flex1, gs.gap2]}>
            <PrimaryText size={14} weight="medium" numberOfLines={1}>
              {name}
            </PrimaryText>
            <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1}>
              {subline}
            </PrimaryText>
          </View>
        </View>

        <View
          style={[gs.rounded12, gs.px14, gs.py12, gs.mt8, gs.mb15, {backgroundColor: colors.containerColor}]}
          accessible
          accessibilityLabel={[
            form.priced ? t('accounts.zeroSaysPriced') : t('accounts.zeroSaysEntries'),
            derived,
          ].join(', ')}>
          <PrimaryText size={11} color={colors.secondaryText}>
            {form.priced ? t('accounts.zeroSaysPriced') : t('accounts.zeroSaysEntries')}
          </PrimaryText>
          <Amount size={24} weight="bold">
            {derived}
          </Amount>
        </View>

        <CustomInput
          colors={colors}
          input={form.balance}
          setInput={form.setBalance}
          placeholder="0"
          label={fieldLabel}
          keyboardType={form.owes ? 'decimal-pad' : 'numbers-and-punctuation'}
          autoFocus
        />

        <DatePicker
          setShowDatePicker={setShowDatePicker}
          createdAt={form.pickerDate}
          showDatePicker={showDatePicker}
          setCreatedAt={form.setPickerDate}
          label={t('accounts.atEndOf')}
          maxDate={new Date()}
        />

        {words ? (
          <View
            accessibilityLiveRegion="polite"
            testID="count-gap"
            style={[gs.rounded12, gs.px14, gs.py12, gs.mt10, {backgroundColor: colors.containerColor}]}>
            <PrimaryText size={14} weight="semibold">
              {words.line}
            </PrimaryText>
            <PrimaryText size={11} style={gs.mt6}>
              {words.kept}
            </PrimaryText>
            {words.hint ? (
              <PrimaryText size={11} color={colors.secondaryText} style={gs.mt6}>
                {words.hint}
              </PrimaryText>
            ) : null}
          </View>
        ) : null}

        <View style={gs.mt15}>
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={t('accounts.saveWord')}
            disabled={!form.isValid || form.saving}
          />
        </View>
        {form.priced ? null : (
          <PrimaryText size={11} color={colors.secondaryText} style={[gs.mt10, gs.px3]}>
            {t('accounts.countFootnote')}
          </PrimaryText>
        )}
      </FormScroll>
    </PrimaryView>
  );
};
