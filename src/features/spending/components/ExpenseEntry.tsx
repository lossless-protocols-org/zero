import {ScrollView, TextInput, View} from 'react-native';
import React, {useRef, useState, memo} from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../ui/atoms/FormScroll';
import {AppHeader} from '../../../ui/atoms/AppHeader';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {CategoryContainer} from '../../../ui/molecules/CategoryContainer';
import {EntryLine} from '../../../ui/molecules/EntryLine';
import {RepeatPicker} from '../../../ui/molecules/RepeatPicker';
import {displayAccountName, displayCategoryName} from '../../../i18n/displayNames';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {goBack} from '../../../platform/navigationUtils';
import {DatePicker} from '../../../ui/atoms/DatePicker';
import {expenseDescriptionSchema, expenseSchema} from '../../../i18n/validationSchema';
import {logRejection} from '../../../platform/errorLog';
import {gs} from '../../../ui/globalStyles';
import {AmountInput} from '../../../ui/atoms/AmountInput';
import {useExpenseForm, type EditedExpense} from '../hooks/useExpenseForm';
import {ExpenseRefunds} from './ExpenseRefunds';
import {useDailyAllowanceHint} from '../hooks/useDailyAllowanceHint';
import {Amount} from '../../../ui/atoms/Amount';
import {Icon} from '../../../ui/atoms/Icons';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import type {QuickAddDraft} from '../../../ui/quickAddDraft';

interface ExpenseEntryProps {
  /** The transaction being edited; absent when adding one. */
  editing?: EditedExpense;
  /** Values carried over from the quick-add sheet ("More details"). */
  draft?: QuickAddDraft;
  /** Home's add form: the Spent or Money in switch under the header (round three). */
  kindSwitch?: React.ReactNode;
}

const ExpenseEntryComponent: React.FC<ExpenseEntryProps> = ({editing, draft, kindSwitch}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const [showDatePicker, setShowDatePicker] = useState(false);
  // Keyboard flow: title → amount (→ description first when editing one), then the keyboard closes.
  const descriptionRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const amountRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const {
    account,
    repeat,
    categories,
    selectedCategories,
    toggleCategorySelection,
    addCategory,
    fromHistory,
    createdAt,
    setCreatedAt,
    expenseTitle,
    setExpenseTitle,
    expenseDescription,
    setExpenseDescription,
    expenseAmount,
    setExpenseAmount,
    expenseAmountError,
    handleAmountBlur,
    isValid,
    save,
  } = useExpenseForm(editing, draft);
  const formatAmount = useFormatAmount();
  // Not on board a-add; kept so the budget's daily figure still answers "can I spend this today".
  const dailyBudgetInfo = useDailyAllowanceHint({
    createdAt,
    amount: expenseAmount,
    original: editing ? {amount: editing.amount, date: editing.date} : undefined,
  });

  return (
    <PrimaryView colors={colors}>
      <FormScroll>
        <View style={[gs.mb20, gs.mt20]}>
          <AppHeader
            onPress={() => goBack()}
            colors={colors}
            text={editing ? t('transaction.editTitle') : t('transaction.addTitle')}
          />
        </View>
        {kindSwitch}

        <CustomInput
          colors={colors}
          input={expenseTitle}
          setInput={setExpenseTitle}
          placeholder={t('transaction.titlePlaceholder')}
          label={t('transaction.titleLabel')}
          schema={expenseSchema}
          returnKeyType="next"
          onSubmitEditing={() => (editing?.description ? descriptionRef : amountRef).current?.focus()}
        />
        {/* Optional, as in 2.8 (owner, M14a): it never takes focus by itself. Adding, the title's
          Next goes straight to the amount, so the taps to add stay as they were. Hidden while
          Repeat is on (Pro): a rule has no description, so one typed there would not be kept. */}
        {repeat.repeats ? null : (
          <CustomInput
            ref={descriptionRef}
            colors={colors}
            input={expenseDescription}
            setInput={setExpenseDescription}
            placeholder={t('transaction.descriptionPlaceholder')}
            label={t('transaction.descriptionLabel')}
            schema={expenseDescriptionSchema}
            returnKeyType="next"
            onSubmitEditing={() => amountRef.current?.focus()}
          />
        )}

        <PrimaryText size={12} color={colors.secondaryText} style={gs.mb5}>
          {t('transaction.amountLabel')}
        </PrimaryText>
        <AmountInput
          ref={amountRef}
          value={expenseAmount}
          onChangeText={setExpenseAmount}
          onBlur={handleAmountBlur}
          returnKeyType="done"
          accessibilityLabel={t('transaction.amountLabel')}
          style={expenseAmountError.length > 0 ? gs.mb5 : gs.mb15}
        />
        {expenseAmountError.length > 0 && (
          <View style={gs.mb10}>
            {expenseAmountError.map((error: {message: string}) => (
              <View key={error.message}>
                <PrimaryText size={12} color={colors.accentRed}>
                  {error.message}
                </PrimaryText>
              </View>
            ))}
          </View>
        )}

        {dailyBudgetInfo ? (
          <View style={[gs.rowCenter, gs.gap6, gs.mb10]}>
            <Icon name="target" size={13} color={dailyBudgetInfo.exceeded ? colors.accentOrange : colors.accentGreen} />
            <Amount weight="medium" size={11} color={colors.secondaryText}>
              {t('transaction.dailyBudget', {amount: formatAmount(Math.round(dailyBudgetInfo.dailyBudget))})}
            </Amount>
            <PrimaryText size={11} color={colors.secondaryText}>
              ·
            </PrimaryText>
            <Amount
              weight="medium"
              size={11}
              color={dailyBudgetInfo.exceeded ? colors.accentOrange : colors.accentGreen}>
              {dailyBudgetInfo.exceeded
                ? t('transaction.dailyExceeded', {
                    amount: formatAmount(Math.round(Math.abs(dailyBudgetInfo.dailyRemaining))),
                  })
                : t('transaction.dailyRemaining', {amount: formatAmount(Math.round(dailyBudgetInfo.dailyRemaining))})}
            </Amount>
          </View>
        ) : null}

        {/* Editing only: money that came back on this expense (2.8 refunds). */}
        {editing ? (
          <ExpenseRefunds
            expenseId={editing.id}
            expenseAmount={editing.amount}
            expenseName={editing.title || displayCategoryName(editing.category?.name ?? '', t)}
          />
        ) : null}

        {/* No future dates: the month picker cannot browse future months, so a
          future-dated expense would be saved and then unreachable (B4). */}
        <DatePicker
          setShowDatePicker={setShowDatePicker}
          createdAt={createdAt}
          showDatePicker={showDatePicker}
          setCreatedAt={setCreatedAt}
          label={t('transaction.dateLabel')}
          maxDate={new Date()}
        />

        {account.shown && account.selected ? (
          <EntryLine
            label={t('transaction.accountLabel')}
            value={displayAccountName(account.selected.name, t)}
            onPress={account.pick}
          />
        ) : null}
        {editing ? null : <RepeatPicker repeat={repeat} />}

        <View style={[gs.rowCenter, gs.gap6, gs.mb6, gs.mt15]}>
          <PrimaryText size={12} color={colors.secondaryText}>
            {t('transaction.categoryLabel')}
          </PrimaryText>
          {fromHistory ? (
            <PrimaryText size={11} color={colors.accentGreen} accessibilityLiveRegion="polite">
              · {t('transaction.fromHistory')}
            </PrimaryText>
          ) : null}
        </View>
        {/* A ScrollView for its default flexGrow: when the form fits the screen
          the list takes the space left and Add sits at the bottom. When the
          chips make the form taller than the screen, the list grows with them
          and the whole form scrolls (FormScroll), so every chip and Add can be
          reached; held to one screen, the fifth chip sat under Add (iOS walk
          2026-11-29, IOS-2). nestedScrollEnabled keeps Android's nested
          scrolling as it was; keyboardShouldPersistTaps + keyboardDismissMode
          keep a chip tap from being eaten by the keyboard. */}
        <ScrollView
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag">
          {categories.length === 0 ? (
            // Every expense names a category: with none, say so and offer one, never a silent Add (ONB-1).
            <EntryLine
              label={t('transaction.noCategoryYet')}
              value={t('transaction.addCategoryButton')}
              onPress={addCategory}
            />
          ) : (
            <CategoryContainer
              categories={categories}
              colors={colors}
              toggleCategorySelection={toggleCategorySelection}
              selectedCategories={selectedCategories}
            />
          )}
        </ScrollView>
        <View style={gs.mt4}>
          <PrimaryButton
            onPress={() => logRejection(save())}
            colors={colors}
            buttonTitle={editing ? t('common.update') : t('common.add')}
            disabled={!isValid || selectedCategories.length === 0}
          />
        </View>
      </FormScroll>
    </PrimaryView>
  );
};

export const ExpenseEntry = memo(ExpenseEntryComponent);
