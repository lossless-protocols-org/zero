import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {selectActiveCategories, selectCategoryData} from '../../../store/slices/categoryDataSlice';
import {createExpense, getExpenseAccountId, updateExpenseById} from '../../../data/services/expenseService';
import {useEntryAccount} from '../../../ui/hooks/useEntryAccount';
import type {CategoryData, ExpenseWithCategory} from '../../../domain/types';
import {ensureYearInCache} from '../../../data/services/availableYearsCache';
import {findCategoryIdForTitle, getExpenseRowsSince} from '../../../data/services/expenseService';
import {quickWindowStart, rankQuickCategories} from '../../../data/services/categoryService';
import {appendErrorLog} from '../../../platform/errorLog';
import {createAmountSchema, expenseDescriptionSchema, optionalTitleSchema} from '../../../i18n/validationSchema';
import {displayCategoryName} from '../../../i18n/displayNames';
import {formatDate, getISODateTime, toDayKey} from '../../../domain/dates';
import type {IsoDay} from '../../../domain/types';
import {saveRepeating, useRepeat} from '../../../ui/hooks/useRepeat';
import {navigate} from '../../../platform/navigationUtils';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {useReportSaveFailure} from '../../../ui/hooks/useReportFailure';
import {RefundRuleError, getRefundsByExpense} from '../../../data/services/refundService';
import {netSpent} from '../../../domain/periodMath';
import {useDialog} from '../../../ui/context/DialogContext';
import {useTranslation} from 'react-i18next';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useLinkedConfirm} from '../../../ui/hooks/useLinkedConfirm';
import type {EntryFields, QuickAddDraft} from '../../../ui/quickAddDraft';

/** How long typing must pause before the title is looked up in the history (2.8). */
const HISTORY_PAUSE_MS = 400;

/** The longest title an expense may have (expenseSchema); the category's name is cut to it. */
const TITLE_MAX = 25;

/**
 * The title an expense is saved with (D-G): the one typed, or with none the
 * category's name, cut to 25 as the quick-add sheet does (useQuickAdd), so a
 * later edit of the row is never blocked by the title rule.
 */
const titleOrCategory = (typed: string, categoryName: string): string =>
  typed.trim() ? typed : categoryName.slice(0, TITLE_MAX);

/** The transaction being edited, as read from the database (M19). */
export type EditedExpense = ExpenseWithCategory;

/**
 * Re-selects the expense's category by id. Never by name: a soft-deleted
 * category is not in the active list, and matching a same-named active one
 * would move the expense on save without the user choosing it.
 */
const matchCategory = (categories: CategoryData[], target: {id: string} | undefined): CategoryData[] => {
  const match = target ? categories.find(category => category.id === target.id) : undefined;
  return match ? [match] : [];
};

/**
 * State and save for the add/edit transaction form; `editing` absent = add.
 * `draft` pre-fills an add from the quick-add sheet's "More details"; `carried`, from
 * the Money in side of the same add screen (its switch).
 */
export const useExpenseForm = (
  editing?: EditedExpense,
  draft?: QuickAddDraft,
  carried?: EntryFields,
  keptCategoryId?: string,
) => {
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  const active = useAppSelector(selectActiveCategories);
  const all = useAppSelector(selectCategoryData);
  // An edited entry keeps its own category even once archived: selected, shown, and saved as it was (F70).
  const editedCategoryId = editing?.category?.id;
  const categories = useMemo(() => {
    const own = editedCategoryId ? all.find(category => category.id === editedCategoryId) : undefined;
    return own && !own.categoryStatus ? [...active, own] : active;
  }, [active, all, editedCategoryId]);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<CategoryData[]>(
    editing
      ? matchCategory(categories, editing.category)
      : keptCategoryId
        ? matchCategory(categories, {id: keptCategoryId})
        : [],
  );
  const [createdAt, setCreatedAt] = useState(editing?.date ?? draft?.date ?? carried?.date ?? getISODateTime());
  const [expenseTitle, setExpenseTitle] = useState(editing?.title ?? draft?.title ?? carried?.text ?? '');
  const [expenseDescription, setExpenseDescription] = useState(editing?.description ?? '');
  const [expenseAmount, setExpenseAmount] = useState(
    editing ? String(editing.amount) : (draft?.amount ?? carried?.amount ?? ''),
  );
  // Pro's account row. An edit shows the expense's own account; it is sent only if the user picks another (L6).
  const [currentAccountId, setCurrentAccountId] = useState<string | null>(null);
  const editingId = editing?.id;
  useEffect(() => {
    if (!editingId) {
      return;
    }
    let live = true;
    getExpenseAccountId(editingId)
      .then(id => {
        if (live) {
          setCurrentAccountId(id);
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [editingId]);
  const account = useEntryAccount(currentAccountId, draft?.accountId);
  // Repeat (Pro, adding only): the rule starts on the entry's day (board a-add-repeat).
  const repeat = useRepeat(toDayKey(createdAt) as IsoDay); // toDayKey gives YYYY-MM-DD
  const repeating = !editing && repeat.repeats;
  /** A rule names its account: the one picked, else the one the row shows (the default). */
  const ruleAccountId = account.chosen ?? account.selected?.id;

  // Limits follow the currency: a yen has no decimals, COP amounts run into
  // the millions. A flat 1,000,000 cap blocked ordinary expenses (B6).
  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const expenseAmountError = hasInteracted ? amountSchema.issues(Number(expenseAmount)) : [];
  const amountIsValid = amountSchema.isValid(Number(expenseAmount));
  // D-G: the title is optional; an empty one is saved as the category's name.
  const isValid =
    optionalTitleSchema.isValid(expenseTitle) &&
    expenseDescriptionSchema.isValid(expenseDescription) &&
    amountIsValid &&
    (!repeating || ruleAccountId !== undefined);

  // In edit mode (or from a quick-add draft) the initial state above runs
  // before the category slice is populated, which would leave the expense
  // looking uncategorised (and the button disabled). Re-sync once the
  // categories actually arrive.
  // D-09: or the one picked here before a look at Money in.
  const targetCategoryId = editing?.category?.id ?? draft?.categoryId ?? keptCategoryId;
  useEffect(() => {
    if (!targetCategoryId) {
      return;
    }
    setSelectedCategories(current => {
      if (current.length > 0) {
        return current;
      }
      const match = matchCategory(categories, {id: targetCategoryId});
      return match.length ? match : current;
    });
  }, [targetCategoryId, categories]);

  // Categorise from history (2.8): adding, with no category chosen by hand,
  // a pause in typing the title preselects the category of the newest
  // expense with the same title. Any tap on a chip takes over for good; a
  // title with no history takes back only a preselection it made itself.
  const [categoryChosen, setCategoryChosen] = useState(Boolean(editing || draft?.categoryId));
  const [fromHistory, setFromHistory] = useState(false);
  const lookup = useRef(0);
  /** The current selection is the history's, not the user's. */
  const suggested = useRef(false);
  useEffect(() => {
    if (categoryChosen || !userId) {
      return;
    }
    const ticket = ++lookup.current;
    const timer = setTimeout(() => {
      findCategoryIdForTitle(userId, expenseTitle)
        .then(id => {
          if (ticket !== lookup.current) {
            return; // the title changed again since
          }
          const match = id ? categories.find(category => category.id === id) : undefined;
          if (match) {
            setSelectedCategories([match]);
          } else if (suggested.current) {
            setSelectedCategories([]);
          }
          suggested.current = Boolean(match);
          setFromHistory(Boolean(match));
        })
        .catch((error: unknown) => appendErrorLog(error, false));
    }, HISTORY_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [expenseTitle, categoryChosen, userId, categories]);

  // D-G: the chips are the most used categories first (the quick-add sheet's
  // order). The uses are read once; the list itself follows the store, so a
  // category made from this form shows at once.
  const [usedCategoryIds, setUsedCategoryIds] = useState<readonly string[]>([]);
  useEffect(() => {
    if (!userId) {
      return;
    }
    let live = true;
    getExpenseRowsSince(userId, quickWindowStart(new Date()))
      .then(rows => {
        if (live) {
          setUsedCategoryIds(rows.map(row => row.categoryId));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId]);
  // The edited entry's archived category is not ranked (only active ones are): it is offered last (F70).
  const quickCategories = useMemo(() => {
    const ranked = rankQuickCategories([...categories], usedCategoryIds);
    const archived = categories.filter(category => category.categoryStatus === false);
    return archived.length > 0 ? [...ranked, ...archived] : ranked;
  }, [categories, usedCategoryIds]);

  // Gates validation errors: don't flag an amount until the user has left the
  // field, so "0." mid-typing doesn't render as an error.
  // The amount is focused when Add spent opens (D-G): leaving it empty is not an answer yet, so no error then.
  const handleAmountBlur = useCallback(() => {
    if (expenseAmount.trim() !== '') {
      setHasInteracted(true);
    }
  }, [expenseAmount]);

  // A failed save used to be visible only in a __DEV__ console — in production
  // the tap did nothing and the user had no idea whether anything was stored (B5).
  const reportSaveFailure = useReportSaveFailure('transaction.saveFailed');
  const {showAlert} = useDialog();
  const confirmLinked = useLinkedConfirm();
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();

  /** An edit the refunds forbid (lower than what came back, or after a refund's day): say which. */
  const explainRefundRule = useCallback(
    async (error: RefundRuleError, expenseId: string) => {
      if (error.rule === 'expenseBelowRefunds') {
        const refunded = netSpent(await getRefundsByExpense(expenseId), []);
        await showAlert({type: 'error', message: t('refund.expenseBelowRefunds', {amount: formatAmount(refunded)})});
        return;
      }
      await showAlert({type: 'error', message: t('refund.expenseAfterRefund')});
    },
    [showAlert, t, formatAmount],
  );

  // M7 (audit 2026-11-29): two taps in one frame both got past `isValid`, and with Repeat on made
  // two rules. A ref, not state: it holds before React renders again. Released only on a failure;
  // a saved form is leaving the screen.
  const savingRef = useRef(false);
  const save = useCallback(async () => {
    const category = selectedCategories[0];
    if (!isValid || !category || savingRef.current) {
      return;
    }
    savingRef.current = true;
    const title = titleOrCategory(expenseTitle, displayCategoryName(category.name, t));
    // A let-go expense moves its settlement row's amount, date and account: say so first (D-M).
    const moves =
      editing !== undefined &&
      (Number(expenseAmount) !== editing.amount ||
        createdAt !== editing.date ||
        (account.chosen !== undefined && account.chosen !== currentAccountId));
    if (moves && (await confirmLinked({kind: 'expense', id: editing.id}, 'edit')) === 'cancelled') {
      savingRef.current = false;
      return;
    }
    try {
      if (editing) {
        await updateExpenseById(
          editing.id,
          category.id,
          title,
          Number(expenseAmount),
          expenseDescription,
          createdAt,
          account.chosen,
        );
      } else if (repeating && repeat.cadence !== null && ruleAccountId !== undefined) {
        await saveRepeating(
          userId,
          {
            target: 'expense',
            title,
            categoryId: category.id,
            accountId: ruleAccountId,
            amount: Number(expenseAmount),
          },
          {cadence: repeat.cadence, day: toDayKey(createdAt) as IsoDay, endDate: repeat.endDate}, // toDayKey gives YYYY-MM-DD
        );
      } else {
        await createExpense(userId, title, Number(expenseAmount), expenseDescription, category.id, createdAt, {
          accountId: account.chosen,
        });
      }
    } catch (error) {
      savingRef.current = false;
      if (editing && error instanceof RefundRuleError) {
        await explainRefundRule(error, editing.id);
        return;
      }
      await reportSaveFailure(error);
      return;
    }
    ensureYearInCache(userId, Number.parseInt(formatDate(createdAt, 'YYYY'), 10));
    leaveSaved(); // the list underneath reads what it shows again on focus (useFreshWhileFocused)
  }, [
    isValid,
    selectedCategories,
    editing,
    userId,
    expenseTitle,
    expenseAmount,
    expenseDescription,
    createdAt,
    account.chosen,
    repeating,
    repeat.cadence,
    repeat.endDate,
    ruleAccountId,
    reportSaveFailure,
    explainRefundRule,
    currentAccountId,
    confirmLinked,
    t,
  ]);

  /**
   * "Add Category" from this form: the category made there comes back
   * chosen. The form notes the categories it has, then picks the one that
   * appears; the store learns of it through the session follower
   * (store/followSession). Nothing appearing (the user went back) leaves the
   * choice as it was. It used to come back unselected (found on the Moto,
   * 2026-11-09; the manual test expected it chosen).
   */
  const knownBeforeAdd = useRef<ReadonlySet<string> | null>(null);
  const addCategory = useCallback(() => {
    knownBeforeAdd.current = new Set(categories.map(category => category.id));
    navigate('AddCategoryScreen', {});
  }, [categories]);
  useEffect(() => {
    const known = knownBeforeAdd.current;
    const created = known ? categories.find(category => !known.has(category.id)) : undefined;
    if (!created) {
      return;
    }
    knownBeforeAdd.current = null;
    setCategoryChosen(true);
    lookup.current++;
    suggested.current = false;
    setFromHistory(false);
    setSelectedCategories([created]);
  }, [categories]);

  const toggleCategorySelection = useCallback((category: CategoryData) => {
    setCategoryChosen(true);
    // Void a lookup already in flight: its answer would otherwise land after this tap and
    // replace the user's choice with the history's (audit 2026-11-08 §3.3).
    lookup.current++;
    suggested.current = false;
    setFromHistory(false);
    // Compare by id, not object identity: fetchCategories() replaces the array
    // with fresh objects, and reference equality would then fail to deselect.
    setSelectedCategories(current => (current.some(selected => selected.id === category.id) ? [] : [category]));
  }, []);

  return {
    account,
    repeat,
    categories,
    /** The categories most used first, for the chips (D-G). */
    quickCategories,
    selectedCategories,
    toggleCategorySelection,
    addCategory,
    /** The chosen category came from an earlier expense with this title (shown as a hint). */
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
    /** The amount is one that can be saved: the pinned button may name it ("Add ₹130", D-G). */
    amountIsValid,
    handleAmountBlur,
    isValid,
    save,
  };
};
