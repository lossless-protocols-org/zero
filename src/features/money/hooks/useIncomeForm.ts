import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {selectIncomeCategories} from '../../../store/slices/categoryDataSlice';
import {IncomeRuleError, createIncome, deleteIncome, updateIncome} from '../../../data/services/incomeService';
import {createAmountSchema, expenseDescriptionSchema} from '../../../i18n/validationSchema';
import {getISODateTime, isIsoDay, isYearMonth, toDayKey} from '../../../domain/dates';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {useUndo} from '../../../ui/context/UndoContext';
import {displayCategoryName} from '../../../i18n/displayNames';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useLinkedConfirm} from '../../../ui/hooks/useLinkedConfirm';
import type {IncomeData, IsoDay} from '../../../domain/types';
import {saveRepeating, useRepeat} from '../../../ui/hooks/useRepeat';
import {useIncomeCategories} from '../../../ui/hooks/useIncomeCategories';
import {useEntryAccount} from '../../../ui/hooks/useEntryAccount';
import type {EntryFields, IncomeDraft} from '../../../ui/quickAddDraft';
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
/** `carried`: what the Spent side of the add screen had typed when its switch was used. */
export const useIncomeForm = (
  editing?: IncomeData,
  yearMonth?: string,
  draft?: IncomeDraft,
  carried?: EntryFields,
  keptCategoryId?: string,
) => {
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const confirmLinked = useLinkedConfirm();
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  // As this tier lists them: one without Pro, so a hidden category is never offered (3.0, L5).
  // An entry being edited keeps its own category whatever is listed: the save sends it back unchanged.
  const {listed: categories} = useIncomeCategories();
  const everyCategory = useAppSelector(selectIncomeCategories);
  // D-09: or the one picked here before a look at Spent.
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? keptCategoryId ?? '');
  const [pickerDate, setPickerDate] = useState(() => {
    if (editing) {
      return `${editing.date}T09:00:00`;
    }
    return draft ? `${draft.date}T09:00:00` : (carried?.date ?? initialPickerDate(yearMonth));
  });
  const [amount, setAmount] = useState(editing ? String(editing.amount) : (draft?.amount ?? carried?.amount ?? ''));
  const [note, setNote] = useState(editing?.note ?? carried?.text ?? '');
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
    // A let-go money in moves its settlement row's amount, date and account: say so first (D-M).
    const moves =
      editing !== undefined &&
      (Number(amount) !== editing.amount ||
        day !== editing.date ||
        (account.chosen !== undefined && account.chosen !== editing.accountId));
    if (moves && (await confirmLinked({kind: 'income', id: editing.id}, 'edit')) === 'cancelled') {
      savingRef.current = false;
      return;
    }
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
    leaveSaved(); // Money reads its month again on focus (useFreshWhileFocused)
  }, [
    isValid,
    day,
    categoryId,
    amount,
    note,
    account.chosen,
    editing,
    confirmLinked,
    userId,
    showAlert,
    messageFor,
    repeating,
    repeat.cadence,
    repeat.endDate,
    ruleAccountId,
  ]);

  // R5, owner ruling D-N: one money in is a single entry, so no confirm. The delete waits behind
  // the app's undo strip, which names it and shows on the screen this one goes back to. A let-go
  // money in deletes its settlement row too, so it still asks, naming that row (D-M), and goes at once.
  const {offer} = useUndo();
  const formatAmount = useFormatAmount();
  const remove = useCallback(async () => {
    if (!editing) {
      return;
    }
    const linked = await confirmLinked({kind: 'income', id: editing.id}, 'delete');
    if (linked === 'cancelled') {
      return;
    }
    const failed = async (error: unknown) => {
      appendErrorLog(error, false);
      await showAlert({type: 'error', message: t('money.deleteFailed')});
    };
    const id = editing.id;
    if (linked === 'confirmed') {
      try {
        await deleteIncome(id);
      } catch (error) {
        await failed(error);
        return;
      }
      leaveSaved();
      return;
    }
    // B165: named by its own category whatever is listed: an archived one, or one Free does not list.
    const category = everyCategory.find(c => c.id === editing.categoryId);
    const named = {
      title: editing.note || (category ? displayCategoryName(category.name, t) : ''),
      amount: formatAmount(editing.amount),
    };
    offer({
      message: t('transaction.deleted', named),
      undoLabel: t('transaction.undoDeleting', named),
      announce: t('transaction.deletedAnnounce', named),
      hides: id,
      commit: () => deleteIncome(id),
      onFailed: failed,
      leaving: true,
    });
    leaveSaved();
  }, [editing, confirmLinked, everyCategory, offer, formatAmount, showAlert, t]);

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
    /** The amount is one that can be saved: the pinned button may name it ("Add ₹130", D-G). */
    amountIsValid: schemaIssues.length === 0,
    // The amount is focused when Money in opens: leaving it empty is not an answer yet, so no error then.
    onAmountBlur: () => {
      if (amount.trim() !== '') {
        setHasInteracted(true);
      }
    },
    isValid,
    saving,
    save,
    remove,
  };
};
