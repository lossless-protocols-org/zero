import React, {useState} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {ItemContext} from '../../../../ui/molecules/ItemContext';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {AmountInput} from '../../../../ui/atoms/AmountInput';
import {DatePicker} from '../../../../ui/atoms/DatePicker';
import {SegmentedControl} from '../../../../ui/molecules/SegmentedControl';
import {ChoiceChips} from '../../../../ui/molecules/ChoiceChips';
import {PickerField} from '../../../../ui/molecules/PickerField';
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
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {useDiscardGuard} from '../../../../ui/hooks/useDiscardGuard';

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
  // F143 (A4): Back asks before dropping a change; ready once the person and accounts are read.
  useDiscardGuard(
    [form.amount, form.pickerDate, form.way, form.category?.id, form.account?.id, form.accountName],
    form.person !== null || form.missing,
  );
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
  // F128: the account with its balance today, as Move money's From and To say it; the balance on a
  // line of its own under the name, whole (A11Y-009).
  const accountBalance = form.account
    ? standingWords(formatAmount, form.account.side, form.account.balance, t)
    : undefined;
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
  // SE2: while paying back, a pointer to letting go; letting go, "After this" says what it does, once.
  const pointerKey = form.theyOwe ? 'debtsTab.letGoPointer' : 'debtsTab.theyLetGoPointer';

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="form" title={t('debtsTab.settleUp')} leading="back" onLeading={goBack} />
      <FormScroll
        footer={
          <>
            {form.way === 'letGo' && !form.category ? (
              <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb8}>
                {t('debtsTab.pickCategory')}
              </PrimaryText>
            ) : null}
            <PrimaryButton
              onPress={() => logRejection(form.save())}
              colors={colors}
              buttonTitle={t('debtsTab.settle')}
              disabled={!form.isValid || form.saving}
            />
          </>
        }>
        {form.missing ? (
          <PrimaryText token="body" color={colors.secondaryText} style={gs.mb15}>
            {t('common.recordMissing')}
          </PrimaryText>
        ) : null}

        {/* P4-H8: who is settled, as the form's first row. */}
        {person ? (
          <ItemContext
            title={person.name}
            status={owes}
            dynamicIcon={person.icon || 'user'}
            tint={person.color || undefined}
          />
        ) : null}

        <PrimaryText token="meta" color={colors.secondaryText} style={[gs.mt15, gs.mb6]}>
          {t('debtsTab.whatHappened')}
        </PrimaryText>
        <SegmentedControl
          options={ways}
          value={form.way}
          onChange={way => {
            // SE1: a debt let go asks for its category at once; none is chosen for the user (F130: nor kept).
            if (way !== form.way) {
              setCategoriesOpen(way === 'letGo');
            }
            form.setWay(way);
          }}
        />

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

        {form.way === 'paidBack' && form.pro ? (
          <PickerField
            label={form.theyOwe ? t('debtsTab.into') : t('debtsTab.from')}
            value={accountName}
            detail={accountBalance}
            onPress={form.pickAccount}
            style={gs.mt10}
          />
        ) : null}
        {form.way === 'letGo' ? (
          <>
            {/* SE3: the row that opens the chips is hidden while they are open. */}
            {categoriesOpen ? null : (
              <PickerField
                label={t('debtsTab.category')}
                value={form.category ? displayCategoryName(form.category.name, t) : t('debtsTab.pickCategory')}
                onPress={() => setCategoriesOpen(true)}
                style={gs.mt10}
              />
            )}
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

        {after ? (
          <View
            accessibilityLiveRegion="polite"
            style={[gs.rounded12, gs.px14, gs.py12, gs.mt10, {backgroundColor: colors.containerColor}]}>
            <PrimaryText token="meta">{after}</PrimaryText>
          </View>
        ) : null}
        {/* B5 §6, SE2: only while paying back; it teaches, then steps behind an (i). */}
        <View style={gs.mt10}>
          <HintDisclosure key={pointerKey} id={pointerKey} text={t(pointerKey)} showFor={form.way === 'paidBack'} />
        </View>
      </FormScroll>
    </PrimaryView>
  );
};
