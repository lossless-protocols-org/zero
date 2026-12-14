import React, {memo, useState} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../ui/atoms/FormScroll';
import {AppBar} from '../../../ui/molecules/AppBar';
import {HintDisclosure} from '../../../ui/molecules/HintDisclosure';
import {useProFeature} from '../../../ui/hooks/useProFeature';
import {useDiscardGuard} from '../../../ui/hooks/useDiscardGuard';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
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
import {EntryKindSwitch} from '../../../ui/molecules/EntryKindSwitch';
import type {EntryCarry, EntryFields, IncomeDraft} from '../../../ui/quickAddDraft';

interface IncomeEntryProps {
  /** The income being edited; absent when adding one. */
  editing?: IncomeData;
  /** A month to date a new entry in (its first day when not the current month); today when absent. */
  yearMonth?: string;
  /** Filled in by reconcile's "Record what's missing" (3.0). */
  draft?: IncomeDraft;
  /** What the Spent side had typed when the add screen's switch was used. */
  carried?: EntryCarry;
  /** Home's add screen: draws the Spent / Money in switch, handed what to carry across. */
  onSwitchKind?: (carry: EntryCarry) => void;
}

/**
 * Money in (board a-add-in): amount, note, day, the category when there is
 * more than one, the account it came into and Repeat (Pro), and what money
 * in is. Deliberately unlike the expense form (R11):
 * no title, no category grid while there is one income category, no
 * daily-allowance hint, no time of day.
 */
const IncomeEntryComponent: React.FC<IncomeEntryProps> = ({editing, yearMonth, draft, carried, onSwitchKind}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const [showDatePicker, setShowDatePicker] = useState(false);
  const form = useIncomeForm(editing, yearMonth, draft, carried?.now, carried?.kept?.inCategoryId);
  // F143 (A4): Back asks before dropping a change; ready once the first category is chosen for a new entry
  // (the opening values then hold it).
  // The fields the add screen's switch carries across (owner walk 2026-12-12).
  const shared: EntryFields = {amount: form.amount, text: form.note, date: form.pickerDate};
  const [openedShared] = useState(() => carried?.opened ?? shared);
  useDiscardGuard(
    {
      ...shared,
      category: form.categoryId,
      account: form.account.chosen,
      repeat: form.repeat.choice,
      repeatEnd: form.repeat.endDate,
    },
    // Not "or no categories": on a cold start they are none only until they land, and the form then
    // picks the first for the user, which is not a change (Phase 4 review). With none at all the form
    // cannot be saved, so no Back drops anything it could have saved.
    form.categoryId !== '',
    carried?.opened,
  );
  const selected = form.categories.filter(c => c.id === form.categoryId);

  const formatAmount = useFormatAmount();
  // F10: a Move exists only with accounts (Pro); Free is told what money in is, without it.
  const hasMoves = useProFeature('accounts');
  // As Add spent (D-G): the pinned button names what it adds once the amount can be saved.
  const buttonTitle = editing
    ? t('common.update')
    : form.amountIsValid
      ? t('transaction.addAmount', {amount: formatAmount(Number(form.amount))})
      : t('common.add');

  return (
    <PrimaryView colors={colors}>
      <AppBar
        variant="form"
        title={editing ? t('money.editTitle') : t('money.addTitle')}
        leading="back"
        onLeading={() => goBack()}
      />
      <FormScroll
        footer={
          <PrimaryButton
            onPress={() => logRejection(form.save())}
            colors={colors}
            buttonTitle={buttonTitle}
            disabled={!form.isValid || form.saving}
          />
        }>
        {/* The same order as Add spent (D-G, F6), so the fields do not jump when the switch is used:
          the amount first (focused when adding), the note, the day, the category, then the account
          and Repeat. */}
        {onSwitchKind ? (
          <EntryKindSwitch
            value="in"
            onChange={() =>
              onSwitchKind({
                now: shared,
                opened: openedShared,
                kept: {...carried?.kept, inCategoryId: form.categoryId || undefined},
              })
            }
          />
        ) : null}
        <AmountInput
          value={form.amount}
          onChangeText={form.setAmount}
          onBlur={form.onAmountBlur}
          autoFocus={!editing}
          returnKeyType="done"
          label={t('transaction.amountLabel')}
          error={form.amountErrors[0]}
          style={gs.mb10}
        />

        <CustomInput
          colors={colors}
          input={form.note}
          setInput={form.setNote}
          placeholder={t('money.notePlaceholder')}
          label={t('money.noteLabel')}
          schema={expenseDescriptionSchema}
          returnKeyType="done"
        />

        {/* No future days: the month picker cannot browse future months (B4). */}
        <DatePicker
          setShowDatePicker={setShowDatePicker}
          createdAt={form.pickerDate}
          showDatePicker={showDatePicker}
          setCreatedAt={form.setPickerDate}
          label={t('transaction.dateLabel')}
          maxDate={new Date()}
        />

        {/* Free has one income category; the choice appears only once there are more (3.0). */}
        {form.categories.length > 1 ? (
          <>
            <PrimaryText token="meta" color={colors.secondaryText} style={[gs.mb6, gs.mt15]}>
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

        {form.account.shown && form.account.selected ? (
          <EntryLine
            label={t('transaction.intoLabel')}
            value={displayAccountName(form.account.selected.name, t)}
            onPress={form.account.pick}
          />
        ) : null}
        {editing ? null : <RepeatPicker repeat={form.repeat} />}

        {/* P5-F2: what money in is, in full for the first views, then "Not new money?". */}
        <View style={gs.mt4}>
          <HintDisclosure
            id="transaction.moneyInHint"
            text={hasMoves ? t('transaction.moneyInHint') : t('transaction.moneyInHintFree')}
            short={t('transaction.moneyInHintShort')}
          />
        </View>

        {editing ? (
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

export const IncomeEntry = memo(IncomeEntryComponent);
