import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {IncomeRuleError, createIncome, deleteIncome, updateIncome} from '../../../data/services/incomeService';
import {createAmountSchema, expenseDescriptionSchema} from '../../../i18n/validationSchema';
import {getISODateTime, isIsoDay, isYearMonth, toDayKey} from '../../../domain/dates';
import {goBack} from '../../../platform/navigationUtils';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import type {IncomeData, IsoDay} from '../../../domain/types';
import {saveRepeating, useRepeat} from '../../../ui/hooks/useRepeat';
import {useIncomeCategories} from '../../../ui/hooks/useIncomeCategories';
import {useEntryAccount} from '../../../ui/hooks/useEntryAccount';
import type {IncomeDraft} from '../../../ui/quickAddDraft';
import {currentPeriodFor} from '../../../pro/monthStart';

/**
 * Where a new income's date starts: today when it falls in the month being viewed, else that
 * month's first day, as the user's months are cut (the 20th with months from the 20th).
 */
const initialPickerDate = (yearMonth: string | undefined): string => {
  const today = getISODateTime();
  // A month that is not one (a hand-typed zero://money/add?yearMonth=…) means "today", never an invalid date.
  if (!isYearMonth(yearMonth)) {
    return today;
  }
  const period = currentPeriodFor(yearMonth);
  const day = toDayKey(today);
  return day >= period.start && day < period.next ? today : `${period.start}T09:00:00`;
};

/**
 * State and save for money in (R11: never from the expense plus). The date is
 * a day (income has no time of day); the picker works in datetimes, so only
 * its day is stored. Every user has an income category from the start (Free
 * has one), so the category is chosen for the user unless they have more.
 */
export const useIncomeForm = (editing?: IncomeData, yearMonth?: string, draft?: IncomeDraft) => {
  const {t} = useTranslation();
  const {showAlert, showDialog} = useDialog();
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  // As this tier lists them: one without Pro, so a hidden category is never offered (3.0, L5).
  // An entry being edited keeps its own category whatever is listed: the save sends it back unchanged.
  const {listed: categories} = useIncomeCategories();
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '');
  const [pickerDate, setPickerDate] = useState(() => {
    if (editing) {
      return `${editing.date}T09:00:00`;
    }
    return draft ? `${draft.date}T09:00:00` : initialPickerDate(yearMonth);
  });
  const [amount, setAmount] = useState(editing ? String(editing.amount) : (draft?.amount ?? ''));
  const [note, setNote] = useState(editing?.note ?? '');
  const [hasInteracted, setHasInteracted] = useState(false);
  const [saving, setSaving] = useState(false);
  // Pro's account row: an account is sent only when the user picked one (L6 on an edit).
  const account = useEntryAccount(editing?.accountId, draft?.accountId);

  // A new entry takes the first income category once they arrive.
  useEffect(() => {
    if (!categoryId && categories[0]) {
      setCategoryId(categories[0].id);
    }
  }, [categoryId, categories]);

  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const schemaIssues = amountSchema.issues(Number(amount));
  const amountErrors = hasInteracted ? schemaIssues.map(issue => issue.message) : [];
  const day = toDayKey(pickerDate);
  // Repeat (Pro, adding only): the rule starts on the entry's day (board a-add-in).
  const repeat = useRepeat(day as IsoDay); // toDayKey gives YYYY-MM-DD
  const repeating = !editing && repeat.repeats;
  /** A rule names its account: the one picked, else the one the row shows (the default). */
  const ruleAccountId = account.chosen ?? account.selected?.id;
  const isValid =
    schemaIssues.length === 0 &&
    categoryId.length > 0 &&
    isIsoDay(day) &&
    expenseDescriptionSchema.isValid(note) &&
    (!repeating || ruleAccountId !== undefined);

  const messageFor = useCallback(
    (error: unknown): string => {
      if (error instanceof IncomeRuleError && error.rule === 'notADay') {
        return t('money.notADay');
      }
      return t('money.saveFailed');
    },
    [t],
  );

  // M7 (audit 2026-11-29): `saving` is render state, so two taps in one frame both read it as
  // false (with Repeat on: two rules). The ref holds at once; released only on a failure.
  const savingRef = useRef(false);
  const save = useCallback(async () => {
    if (!isValid || savingRef.current || !isIsoDay(day)) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const input = {categoryId, amount: Number(amount), date: day, note: note.trim(), accountId: account.chosen};
      if (editing) {
        await updateIncome(editing.id, input);
      } else if (repeating && repeat.cadence !== null && ruleAccountId !== undefined) {
        await saveRepeating(
          userId,
          {target: 'income', title: input.note, categoryId, accountId: ruleAccountId, amount: input.amount},
          {cadence: repeat.cadence, day, endDate: repeat.endDate},
        );
      } else {
        await createIncome(userId, input);
      }
    } catch (error) {
      appendErrorLog(error, false);
      savingRef.current = false;
      setSaving(false);
      await showAlert({type: 'error', message: messageFor(error)});
      return;
    }
    setSaving(false);
    goBack(); // Money reads its month again on focus (useFreshWhileFocused)
  }, [
    isValid,
    day,
    categoryId,
    amount,
    note,
    account.chosen,
    editing,
    userId,
    showAlert,
    messageFor,
    repeating,
    repeat.cadence,
    repeat.endDate,
    ruleAccountId,
  ]);

  const remove = useCallback(async () => {
    if (!editing) {
      return;
    }
    const confirmed = await showDialog({type: 'warning', message: t('money.deleteConfirm')});
    if (!confirmed) {
      return;
    }
    try {
      await deleteIncome(editing.id);
    } catch (error) {
      appendErrorLog(error, false);
      await showAlert({type: 'error', message: t('money.deleteFailed')});
      return;
    }
    goBack();
  }, [editing, showDialog, showAlert, t]);

  return {
    account,
    repeat,
    categories,
    categoryId,
    setCategoryId,
    pickerDate,
    setPickerDate,
    amount,
    setAmount,
    note,
    setNote,
    amountErrors,
    onAmountBlur: () => setHasInteracted(true),
    isValid,
    saving,
    save,
    remove,
  };
};
