import React, {memo, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../ui/atoms/FormScroll';
import {AppHeader} from '../../../ui/atoms/AppHeader';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {AmountInput} from '../../../ui/atoms/AmountInput';
import {DatePicker} from '../../../ui/atoms/DatePicker';
import {CategoryContainer} from '../../../ui/molecules/CategoryContainer';
import {EntryLine} from '../../../ui/molecules/EntryLine';
import {RepeatPicker} from '../../../ui/molecules/RepeatPicker';
import {displayAccountName} from '../../../i18n/displayNames';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useIncomeForm} from '../hooks/useIncomeForm';
import {expenseDescriptionSchema} from '../../../i18n/validationSchema';
import {goBack} from '../../../platform/navigationUtils';
import {logRejection} from '../../../platform/errorLog';
import {gs} from '../../../ui/globalStyles';
import type {IncomeData} from '../../../domain/types';
import type {IncomeDraft} from '../../../ui/quickAddDraft';

interface IncomeEntryProps {
  /** The income being edited; absent when adding one. */
  editing?: IncomeData;
  /** A month to date a new entry in (its first day when not the current month); today when absent. */
  yearMonth?: string;
  /** Filled in by reconcile's "Record what's missing" (3.0). */
  draft?: IncomeDraft;
  /** Home's add form: the Spent or Money in switch under the header (round three). */
  kindSwitch?: React.ReactNode;
}

/**
 * Money in (board a-add-in): note, amount, day, the account it came into
 * and Repeat (Pro), the category when there is more than one, and what money
 * in is. Deliberately unlike the expense form (R11):
 * no title, no category grid while there is one income category, no
 * daily-allowance hint, no time of day.
 */
const IncomeEntryComponent: React.FC<IncomeEntryProps> = ({editing, yearMonth, draft, kindSwitch}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const [showDatePicker, setShowDatePicker] = useState(false);
  const form = useIncomeForm(editing, yearMonth, draft);
  const selected = form.categories.filter(c => c.id === form.categoryId);

  return (
    <PrimaryView colors={colors}>
      <FormScroll>
        <View style={[gs.mb20, gs.mt20]}>
          <AppHeader
            onPress={() => goBack()}
            colors={colors}
            text={editing ? t('money.editTitle') : kindSwitch ? t('transaction.addTitle') : t('money.addTitle')}
          />
        </View>
        {kindSwitch}

        <CustomInput
          colors={colors}
          input={form.note}
          setInput={form.setNote}
          placeholder={t('money.notePlaceholder')}
          label={t('money.noteLabel')}
          schema={expenseDescriptionSchema}
          returnKeyType="done"
        />

        <PrimaryText size={12} color={colors.secondaryText} style={gs.mb5}>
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

        {/* No future days: the month picker cannot browse future months (B4). */}
        <DatePicker
          setShowDatePicker={setShowDatePicker}
          createdAt={form.pickerDate}
          showDatePicker={showDatePicker}
          setCreatedAt={form.setPickerDate}
          label={t('transaction.dateLabel')}
          maxDate={new Date()}
        />

        {form.account.shown && form.account.selected ? (
          <EntryLine
            label={t('transaction.intoLabel')}
            value={displayAccountName(form.account.selected.name, t)}
            onPress={form.account.pick}
          />
        ) : null}
        {editing ? null : <RepeatPicker repeat={form.repeat} />}

        {/* Free has one income category; the choice appears only once there are more (3.0). */}
        {form.categories.length > 1 ? (
          <>
            <PrimaryText size={12} color={colors.secondaryText} style={[gs.mb6, gs.mt15]}>
              {t('money.categoryLabel')}
            </PrimaryText>
            <CategoryContainer
              categories={form.categories}
              colors={colors}
              selectedCategories={selected}
              toggleCategorySelection={category => {
                const match = form.categories.find(c => c.name === category.name);
                if (match) {
                  form.setCategoryId(match.id);
                }
              }}
            />
          </>
        ) : null}
        <PrimaryText size={11} color={colors.secondaryText} style={[gs.mt4, gs.mx3, styles.hint]}>
          {t('transaction.moneyInHint')}
        </PrimaryText>

        <View style={[gs.mt15, gs.gap10]}>
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={editing ? t('common.update') : t('common.add')}
            disabled={!form.isValid || form.saving}
          />
          {editing ? (
            <PrimaryButton
              onPress={() => logRejection(form.remove())}
              colors={colors}
              buttonTitle={t('common.delete')}
              variant="ghost"
            />
          ) : null}
        </View>
      </FormScroll>
    </PrimaryView>
  );
};

export const IncomeEntry = memo(IncomeEntryComponent);

const styles = StyleSheet.create({
  hint: {lineHeight: 15},
});
