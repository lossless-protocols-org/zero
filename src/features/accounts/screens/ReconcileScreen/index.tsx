import React, {useState} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {ItemContext} from '../../../../ui/molecules/ItemContext';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {FigureLine, FigureRule} from '../../../../ui/molecules/FigureLines';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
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
import {CHECK_LABEL} from '../../accountCopy';
import {formatBalance, signedAmount} from '../../../../ui/accountWords';
import {classOf} from '../../../../domain/accounts';
import {fromMoneyUnits, toMoneyUnits} from '../../../../domain/money';
import {gs} from '../../../../ui/globalStyles';
import {useDiscardGuard} from '../../../../ui/hooks/useDiscardGuard';

interface GapWords {
  line: string;
  /** What zero keeps the gap as, in full: said to a screen reader, and shown unless `short` is given. */
  kept: string;
  /** P5-K1: the kept sentence restates the figures above it; when given, this short line is shown in its place. */
  short?: string;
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
  owes: boolean,
  format: (n: number) => string,
  t: TFunction,
): GapWords => {
  const balance = formatBalance(format, value);
  // F118: owed, as the card's own screen and the figure above say it: "you owe ₹1,800", not "−₹1,800".
  const owedNow = owes && value < 0 ? format(-value) : null;
  // F118: a card or a loan is worded in what is owed, as its own screen shows the gap after saving:
  // owing more than the record is "more", and its gap carries the sign turned round.
  const turn = owes ? -1 : 1;
  if (preview.setAside) {
    // B107: the check edited keeps when it was made, so a check made later that day still stands
    // over it. Said before Save, in place of a balance the save would not give.
    return {line: t('accounts.countSetAside'), kept: t('accounts.setAsideKept', {date}), hint: ''};
  }
  // B108: made on its own day, a row added now and dated that day counts after the check (ruling A1).
  const gapHint = t(preview.madeOnItsDay ? 'accounts.gapHintSameDay' : 'accounts.gapHint', {date});
  if (preview.starting) {
    // Its gap is Opening's (thesis Rule 3): the line says how far it is from the record that day.
    const off = turn * fromMoneyUnits(toMoneyUnits(value) - toMoneyUnits(preview.derived));
    const by = format(Math.abs(off));
    const line =
      off === 0
        ? t('accounts.gapMatches')
        : off > 0
          ? t('accounts.gapMoreRecord', {amount: by})
          : t('accounts.gapLessRecord', {amount: by});
    if (later === null) {
      return {
        line,
        kept:
          owedNow === null
            ? t('accounts.startingKept', {date, balance})
            : t('accounts.startingKeptOwed', {date, amount: owedNow}),
        hint: '',
      };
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
  const gap = signedAmount(format, turn * preview.gap);
  if (preview.gap === 0) {
    return {line: t('accounts.gapMatches'), kept: t('accounts.gapMatchesKept', {date}), hint: ''};
  }
  const line = turn * preview.gap > 0 ? t('accounts.gapMoreRecord', {amount}) : t('accounts.gapLessRecord', {amount});
  if (later !== null) {
    // F151: a later check still stands, so the balance from then on does not change: say that, not
    // what the balance becomes. The gap is still kept on this day.
    return {
      line,
      kept: priced
        ? t('accounts.valueKeptBefore', {gap, date, later})
        : t('accounts.gapKeptBefore', {gap, date, later}),
      ...(priced ? {} : {short: t('accounts.gapKeptShort', {gap, date})}),
      hint: priced ? t('accounts.valueHint') : gapHint,
    };
  }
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
    // Which total it is not added to follows the money (held sign); the balance is said as this account reads it.
    kept:
      owedNow !== null
        ? preview.gap > 0
          ? t('accounts.gapKeptMoreOwed', {gap, date, amount: owedNow})
          : t('accounts.gapKeptLessOwed', {gap, date, amount: owedNow})
        : preview.gap > 0
          ? t('accounts.gapKeptMore', {gap, date, balance})
          : t('accounts.gapKeptLess', {gap, date, balance}),
    short: t('accounts.gapKeptShort', {gap, date}),
    hint: gapHint,
  };
};

/**
 * Check balance, Check what you owe, or Update value on a priced account
 * (boards a-count, a-value): what zero says, from the entries; what the
 * owner counts at the end of a day; and the gap, kept in the open under its
 * own name (thesis P3), never spread into Spent or Money in. Opened on a
 * check from its row (A1), it edits that check and offers to remove it.
 */
export const ReconcileScreen = () => {
  const {accountId, checkpointId} = useRoute<RouteProp<HomeStackParamList, 'ReconcileScreen'>>().params;
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const form = useReconcile(accountId, checkpointId);
  // F143 (A4): Back asks before dropping a change; an edited check holds its count once read.
  useDiscardGuard([form.balance, form.pickerDate], !form.editing || form.balance !== '');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const name = form.account ? displayAccountName(form.account.name, t) : '';
  const group = form.account ? classOf(form.account.type) : 'spend';
  const date = formatDisplayDate(form.day, 'dayMonth');
  const later = form.laterCount ? formatDisplayDate(form.laterCount, 'dayMonth') : null;
  const words = form.preview
    ? gapWordsOf(form.preview, form.value, form.priced, date, later, form.owes, formatAmount, t)
    : null;
  const lastDate = form.lastCount ? formatDisplayDate(form.lastCount.date, 'dayMonth') : '';
  const subline = form.priced
    ? form.lastCount
      ? t('accounts.pricedValueAsChecked', {date: lastDate})
      : t('accounts.pricedNeverChecked')
    : form.lastCount
      ? t('accounts.checkedOn', {date: lastDate})
      : t('accounts.neverChecked');
  /** A balance as this account reads it: a card or loan says what is owed, as its statement prints it. */
  const asRead = (balance: number | null) =>
    balance === null
      ? ''
      : form.owes && balance < 0
        ? t('accounts.youOweAmount', {amount: formatAmount(-balance)})
        : formatBalance(formatAmount, balance);
  const derived = asRead(form.derived);
  const zeroSays = form.priced ? t('accounts.zeroSaysPriced') : t('accounts.zeroSaysEntries');
  const fieldLabel = form.priced
    ? t('accounts.worthNow')
    : form.owes
      ? t('accounts.checkOwes')
      : t('accounts.whatYouCount');

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="form" title={t(CHECK_LABEL[group])} leading="back" onLeading={goBack} />
      <FormScroll
        footer={
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={t('accounts.saveWord')}
            disabled={!form.isValid || form.saving}
          />
        }>
        {/* P4-H8: the account checked, as the form's first row. */}
        <ItemContext
          title={name}
          status={subline}
          dynamicIcon={form.account?.icon || 'circle-dot'}
          tint={form.account?.color || undefined}
        />

        {/* K1: what is owed is typed as the statement prints it (no sign, the decimal pad with Done); a
          held balance may be below zero (an overdrawn bank), on a keyboard with a minus. */}
        {/* F119: it focuses itself on mount and Android keeps the keyboard chosen then, so it waits for
          the account: until then a card's field would mount signed, on the keyboard with a minus. B161:
          and for the check being edited: one that says the card owes you opens with its minus. */}
        {form.fieldReady ? (
          <AmountInput
            value={form.balance}
            onChangeText={form.setBalance}
            label={fieldLabel}
            allowNegative={form.signedField}
            error={form.amountError}
            returnKeyType="done"
            testID="count-balance"
            autoFocus
          />
        ) : null}

        <DatePicker
          setShowDatePicker={setShowDatePicker}
          createdAt={form.pickerDate}
          showDatePicker={showDatePicker}
          setCreatedAt={form.setPickerDate}
          label={t('accounts.atEndOf')}
          maxDate={new Date()}
        />

        {/* P5-K1: what zero says, what you count and the gap, as aligned figures; the sentence that
          restated them is said to a screen reader only. */}
        <View
          accessibilityLiveRegion="polite"
          testID="count-gap"
          style={[gs.rounded12, gs.px14, gs.py12, gs.mt10, {backgroundColor: colors.containerColor}]}>
          <FigureLine label={zeroSays} figure={derived} />
          {words ? (
            <>
              <FigureLine
                label={form.priced ? t('accounts.youSayWorth') : t('accounts.youCount')}
                figure={asRead(form.value)}
              />
              <FigureRule colors={colors} />
              <View accessible accessibilityLabel={[words.line, words.kept].join(' ')}>
                <PrimaryText token="body" weight="semibold">
                  {words.line}
                </PrimaryText>
                <PrimaryText token="meta" color={words.short ? colors.secondaryText : undefined} style={gs.mt6}>
                  {words.short ?? words.kept}
                </PrimaryText>
              </View>
            </>
          ) : null}
        </View>
        {/* F149: mounted for the whole visit, shown only while there is a gap, so typing a count that
          matches and then one that does not is still one view of the hint. */}
        <View style={words?.hint ? gs.mt6 : undefined}>
          <HintDisclosure
            id={form.priced ? 'accounts.valueHint' : 'accounts.gapHint'}
            text={words?.hint ?? ''}
            showFor={Boolean(words?.hint)}
          />
        </View>
        {form.editing ? (
          // A1: a check opened from its row is removed here, at the foot, after a danger confirm.
          <View style={gs.mt20}>
            <PrimaryButton
              onPress={() => logRejection(form.remove())}
              colors={colors}
              variant="danger"
              buttonTitle={t('accounts.removeThisCheck')}
            />
          </View>
        ) : null}
      </FormScroll>
    </PrimaryView>
  );
};
