import {Keyboard, TextInput, View} from 'react-native';
import React, {useRef, useState, memo} from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../ui/atoms/PrimaryView';
import {FormScroll, type FormScrollHandle} from '../../../ui/atoms/FormScroll';
import {AppBar} from '../../../ui/molecules/AppBar';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {CategoryQuickPick} from '../../../ui/molecules/CategoryQuickPick';
import {EntryLine} from '../../../ui/molecules/EntryLine';
import {RepeatPicker} from '../../../ui/molecules/RepeatPicker';
import {displayAccountName, displayCategoryName} from '../../../i18n/displayNames';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {goBack} from '../../../platform/navigationUtils';
import {DatePicker} from '../../../ui/atoms/DatePicker';
import {expenseDescriptionSchema, optionalTitleSchema, type FieldRules} from '../../../i18n/validationSchema';
import {logRejection} from '../../../platform/errorLog';
import {gs} from '../../../ui/globalStyles';
import {AmountInput} from '../../../ui/atoms/AmountInput';
import {useExpenseForm, type EditedExpense} from '../hooks/useExpenseForm';
import {ExpenseRefunds} from './ExpenseRefunds';
import {useDailyAllowanceHint} from '../hooks/useDailyAllowanceHint';
import {Amount} from '../../../ui/atoms/Amount';
import {Icon} from '../../../ui/atoms/Icons';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useDiscardGuard} from '../../../ui/hooks/useDiscardGuard';
import {EntryKindSwitch} from '../../../ui/molecules/EntryKindSwitch';
import type {EntryCarry, EntryFields, QuickAddDraft} from '../../../ui/quickAddDraft';

/**
 * ADD-025 (manual 2026-12): the title's length error names the field "Title", its plain name,
 * not its label "Title (optional)": the rules' own field name, whatever label is passed.
 */
const titleRules: FieldRules<string> = {
  issues: value => optionalTitleSchema.issues(value),
  isValid: optionalTitleSchema.isValid,
};

interface ExpenseEntryProps {
  /** The transaction being edited; absent when adding one. */
  editing?: EditedExpense;
  /** Values carried over from the quick-add sheet ("More details"). */
  draft?: QuickAddDraft;
  /** What the Money in side had typed when the add screen's switch was used. */
  carried?: EntryCarry;
  /** Home's add screen: draws the Spent / Money in switch, handed what to carry across. */
  onSwitchKind?: (carry: EntryCarry) => void;
}

const ExpenseEntryComponent: React.FC<ExpenseEntryProps> = ({editing, draft, carried, onSwitchKind}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const [showDatePicker, setShowDatePicker] = useState(false);
  // Keyboard flow (D-G): amount → title, then the keyboard closes over the chips.
  const titleRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const amountRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const formRef = useRef<FormScrollHandle>(null);
  const categoryBlockRef = useRef<React.ElementRef<typeof View>>(null);
  // F5: Add pressed with no category; the message stays until one is picked.
  const [categoryAsked, setCategoryAsked] = useState(false);
  const {
    account,
    repeat,
    categories,
    quickCategories,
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
    amountIsValid,
    handleAmountBlur,
    isValid,
    save,
  } = useExpenseForm(editing, draft, carried?.now, carried?.kept?.spentCategoryId);
  // F143 (A4): Back asks before dropping a change; ready once an edit's or a draft's category has arrived.
  const openingCategoryId = editing?.category?.id ?? draft?.categoryId;
  // The fields the add screen's switch carries across (owner walk 2026-12-12).
  const shared: EntryFields = {amount: expenseAmount, text: expenseTitle, date: createdAt};
  const [openedShared] = useState(() => carried?.opened ?? shared);
  useDiscardGuard(
    {
      ...shared,
      description: expenseDescription,
      category: selectedCategories[0]?.id,
      account: account.chosen,
      repeat: repeat.choice,
      repeatEnd: repeat.endDate,
    },
    !openingCategoryId || selectedCategories.length > 0,
    carried?.opened,
  );
  const formatAmount = useFormatAmount();
  // Not on board a-add; kept so the budget's daily figure still answers "can I spend this today".
  const dailyBudgetInfo = useDailyAllowanceHint({
    createdAt,
    amount: expenseAmount,
    original: editing ? {amount: editing.amount, date: editing.date} : undefined,
  });

  // D-G: the pinned button names what it adds ("Add ₹130") once the amount is one that can be saved.
  const buttonTitle = editing
    ? t('common.update')
    : amountIsValid
      ? t('transaction.addAmount', {amount: formatAmount(Number(expenseAmount))})
      : t('common.add');
  const category = selectedCategories[0];
  const showCategoryError = categoryAsked && category === undefined;

  // F7: the last text field before the chips closes the keyboard and brings them in.
  const showCategories = () => {
    Keyboard.dismiss();
    formRef.current?.scrollTo(categoryBlockRef);
  };
  const add = () => {
    if (category === undefined) {
      setCategoryAsked(true);
      showCategories();
      return;
    }
    logRejection(save());
  };

  return (
    <PrimaryView colors={colors}>
      <AppBar
        variant="form"
        title={editing ? t('transaction.editTitle') : t('transaction.addTitle')}
        leading="back"
        onLeading={() => goBack()}
      />
      <FormScroll
        ref={formRef}
        footer={
          // F5: enabled without a category; pressing then says to pick one (never a silent grey button).
          <PrimaryButton onPress={add} colors={colors} buttonTitle={buttonTitle} disabled={!isValid} />
        }>
        {onSwitchKind ? (
          <EntryKindSwitch
            value="spent"
            onChange={() =>
              onSwitchKind({
                now: shared,
                opened: openedShared,
                kept: {...carried?.kept, spentCategoryId: selectedCategories[0]?.id},
              })
            }
          />
        ) : null}
        {/* D-G (owner, 2026-12-04): the amount first, focused when adding; then the title
          (optional: an empty one is saved as the category's name), the date and the category.
          Account, Repeat and the description follow (F6), so the chips are never under the fold. */}
        <AmountInput
          ref={amountRef}
          value={expenseAmount}
          onChangeText={setExpenseAmount}
          onBlur={handleAmountBlur}
          autoFocus={!editing}
          returnKeyType="next"
          onSubmitEditing={() => titleRef.current?.focus()}
          label={t('transaction.amountLabel')}
          error={expenseAmountError[0]?.message}
          style={gs.mb10}
        />

        {dailyBudgetInfo ? (
          <View style={[gs.rowCenter, gs.gap6, gs.mb10]}>
            <Icon name="target" size={13} color={dailyBudgetInfo.exceeded ? colors.attention : colors.positive} />
            <Amount weight="medium" token="meta" color={colors.secondaryText}>
              {t('transaction.dailyBudget', {amount: formatAmount(Math.round(dailyBudgetInfo.dailyBudget))})}
            </Amount>
            <PrimaryText token="meta" color={colors.secondaryText}>
              ·
            </PrimaryText>
            <Amount weight="medium" token="meta" color={dailyBudgetInfo.exceeded ? colors.attention : colors.positive}>
              {dailyBudgetInfo.exceeded
                ? t('transaction.dailyExceeded', {
                    amount: formatAmount(Math.round(Math.abs(dailyBudgetInfo.dailyRemaining))),
                  })
                : t('transaction.dailyRemaining', {amount: formatAmount(Math.round(dailyBudgetInfo.dailyRemaining))})}
            </Amount>
          </View>
        ) : null}

        <CustomInput
          ref={titleRef}
          colors={colors}
          input={expenseTitle}
          setInput={setExpenseTitle}
          // An empty title is saved as the category: the placeholder shows which.
          placeholder={category ? displayCategoryName(category.name, t) : t('transaction.titlePlaceholder')}
          label={t('transaction.titleOptionalLabel')}
          schema={titleRules}
          returnKeyType="done"
          onSubmitEditing={showCategories}
        />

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

        <View ref={categoryBlockRef} style={[gs.rowCenter, gs.gap6, gs.mb6, gs.mt15]}>
          <PrimaryText token="meta" color={colors.secondaryText}>
            {t('transaction.categoryLabel')}
          </PrimaryText>
          {fromHistory ? (
            <PrimaryText token="meta" color={colors.positive} accessibilityLiveRegion="polite">
              · {t('transaction.fromHistory')}
            </PrimaryText>
          ) : null}
        </View>
        {showCategoryError ? (
          <PrimaryText token="meta" color={colors.error} accessibilityLiveRegion="polite" style={gs.mb6}>
            {t('transaction.pickCategory')}
          </PrimaryText>
        ) : null}
        {categories.length === 0 ? (
          // Every expense names a category: with none, say so and offer one, never a silent Add (ONB-1).
          <EntryLine
            label={t('transaction.noCategoryYet')}
            value={t('transaction.addCategoryButton')}
            onPress={addCategory}
          />
        ) : (
          <CategoryQuickPick categories={quickCategories} selected={category} onSelect={toggleCategorySelection} />
        )}

        {account.shown && account.selected ? (
          <EntryLine
            label={t('transaction.accountLabel')}
            value={displayAccountName(account.selected.name, t)}
            onPress={account.pick}
          />
        ) : null}
        {editing ? null : <RepeatPicker repeat={repeat} />}

        {/* Optional, as in 2.8 (owner, M14a): it never takes focus by itself. Hidden while
          Repeat is on (Pro): a rule has no description, so one typed there would not be kept. */}
        {repeat.repeats ? null : (
          <CustomInput
            colors={colors}
            input={expenseDescription}
            setInput={setExpenseDescription}
            placeholder={t('transaction.descriptionPlaceholder')}
            label={t('transaction.descriptionLabel')}
            schema={expenseDescriptionSchema}
            returnKeyType="done"
          />
        )}

        {/* Editing only: money that came back on this expense (2.8 refunds). */}
        {editing ? (
          <ExpenseRefunds
            expenseId={editing.id}
            expenseAmount={editing.amount}
            expenseName={editing.title || displayCategoryName(editing.category?.name ?? '', t)}
          />
        ) : null}
      </FormScroll>
    </PrimaryView>
  );
};

export const ExpenseEntry = memo(ExpenseEntryComponent);
