import React, {useState} from 'react';
import {TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {Icon} from '../../../../ui/atoms/Icons';
import {Segments} from '../../../../ui/molecules/Segments';
import {ChoiceChips} from '../../../../ui/molecules/ChoiceChips';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {standingWords} from '../../../../ui/accountWords';
import {displayAccountName, displayCategoryName} from '../../../../i18n/displayNames';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import type {HomeStackParamList} from '../../../../navigation/types';
import type {SettleWay} from '../../../../data/services/settleService';
import {useSettleForm} from '../../hooks/useSettleForm';
import {gs} from '../../../../ui/globalStyles';

/** A label, and what is chosen at its end with a chevron (the `line` rows of the boards). */
const PickLine: React.FC<{label: string; value: string; onPress: () => void}> = ({label, value, onPress}) => {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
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
        <Icon name="chevron-right" size={16} color={colors.secondaryText} />
      </View>
    </TouchableOpacity>
  );
};

/**
 * Settle up (board a-settle), opened from a person's screen: who, what
 * happened, the amount and the day, then the account the money went through
 * (Pro, for a payment) or the category (for a debt let go), the after-line,
 * and what each choice does. A payment is a move; a debt let go is Spent or
 * Money in (thesis section 10).
 */
export const SettleScreen = () => {
  const target = useRoute<RouteProp<HomeStackParamList, 'SettleScreen'>>().params;
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const form = useSettleForm(target);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  const person = form.person;
  const owes = person
    ? form.theyOwe
      ? t('accounts.owesYouAmount', {amount: formatAmount(person.balance)})
      : t('accounts.youOweAmount', {amount: formatAmount(-person.balance)})
    : '';
  const ways: ReadonlyArray<{key: SettleWay; label: string}> = form.theyOwe
    ? [
        {key: 'paidBack', label: t('debtsTab.paidMeBack')},
        {key: 'letGo', label: t('debtsTab.iLetItGo')},
      ]
    : [
        {key: 'paidBack', label: t('debtsTab.iPaidThem')},
        {key: 'letGo', label: t('debtsTab.theyLetItGo')},
      ];

  const personAfter =
    person && form.personAfter !== null ? standingWords(formatAmount, 'owed', form.personAfter, t) : '';
  const accountName = displayAccountName(form.accountName, t);
  let after = '';
  if (person && form.value !== null) {
    if (form.way === 'paidBack') {
      after =
        form.pro && form.account && form.accountAfter !== null
          ? t('debtsTab.afterMove', {
              person: person.name,
              personAfter,
              account: accountName,
              accountAfter: standingWords(formatAmount, form.account.side, form.accountAfter, t),
            })
          : t('debtsTab.afterPerson', {person: person.name, personAfter});
    } else {
      const words = {person: person.name, personAfter, amount: formatAmount(form.value)};
      after = form.theyOwe
        ? t(form.pro ? 'debtsTab.afterSpent' : 'debtsTab.afterSpentFree', words)
        : t(form.pro ? 'debtsTab.afterReceived' : 'debtsTab.afterReceivedFree', words);
    }
  }
  const note = form.theyOwe
    ? t(form.pro ? 'debtsTab.letGoNote' : 'debtsTab.letGoNoteFree')
    : t(form.pro ? 'debtsTab.theyLetGoNote' : 'debtsTab.theyLetGoNoteFree');

  return (
    <PrimaryView colors={colors}>
      <FormScroll>
        <View style={[gs.mb10, gs.mt20]}>
          <AppHeader onPress={goBack} colors={colors} text={t('debtsTab.settleUp')} />
        </View>

        {form.missing ? (
          <PrimaryText size={14} color={colors.secondaryText} style={gs.mb15}>
            {t('common.recordMissing')}
          </PrimaryText>
        ) : null}

        {person ? (
          <View style={[gs.rowCenter, gs.minTouch]} accessible accessibilityLabel={[person.name, owes].join(', ')}>
            <View style={[gs.size36, gs.center, gs.rounded10, gs.mr10, {backgroundColor: colors.iconContainer}]}>
              <Icon dynamicName={person.icon || 'user'} size={18} color={person.color || colors.primaryText} />
            </View>
            <View style={[gs.flex1, gs.gap2]}>
              <PrimaryText size={14} weight="medium" numberOfLines={1}>
                {person.name}
              </PrimaryText>
              <PrimaryText size={11} color={colors.secondaryText}>
                {owes}
              </PrimaryText>
            </View>
          </View>
        ) : null}

        <PrimaryText size={12} color={colors.secondaryText} style={[gs.mt15, gs.mb6]}>
          {t('debtsTab.whatHappened')}
        </PrimaryText>
        <Segments choices={ways} value={form.way} onChange={form.setWay} />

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

        {form.way === 'paidBack' && form.pro ? (
          <PickLine
            label={form.theyOwe ? t('debtsTab.into') : t('debtsTab.from')}
            value={accountName}
            onPress={form.pickAccount}
          />
        ) : null}
        {form.way === 'letGo' ? (
          <>
            <PickLine
              label={t('debtsTab.category')}
              value={form.category ? displayCategoryName(form.category.name, t) : ''}
              onPress={() => setCategoriesOpen(open => !open)}
            />
            {categoriesOpen ? (
              <ChoiceChips
                choices={form.categories.map(c => ({key: c.id, label: displayCategoryName(c.name, t)}))}
                value={form.category?.id ?? ''}
                onChange={id => {
                  form.setCategoryId(id);
                  setCategoriesOpen(false);
                }}
              />
            ) : null}
          </>
        ) : null}

        <View
          accessibilityLiveRegion="polite"
          style={[gs.rounded12, gs.px14, gs.py12, gs.mt10, {backgroundColor: colors.containerColor}]}>
          {after ? <PrimaryText size={11}>{after}</PrimaryText> : null}
          <PrimaryText size={11} color={colors.secondaryText} style={after ? gs.mt4 : undefined}>
            {note}
          </PrimaryText>
        </View>

        <View style={[gs.mt15, gs.mb20]}>
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={t('debtsTab.settle')}
            disabled={!form.isValid || form.saving}
          />
        </View>
      </FormScroll>
    </PrimaryView>
  );
};
