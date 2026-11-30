import {useAppDispatch, useAppSelector} from '../../../../store/hooks';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {
  fetchCategories,
  selectActiveCategories,
  selectCategoryData,
  selectIncomeCategories,
} from '../../../../store/slices/categoryDataSlice';
import {selectUserId} from '../../../../store/slices/userIdSlice';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {navigate} from '../../../../platform/navigationUtils';
import {
  CategoryRuleError,
  countCategoryUses,
  mergeCategories,
  reorderCategories,
  softDeleteCategoryById,
  unarchiveCategory,
  getArchivedCategoriesInUse,
  CATEGORY_USERS,
} from '../../../../data/services/categoryService';
import {observeTables} from '../../../../data/services/tableChanges';
import {SheetManager} from 'react-native-actions-sheet';
import {displayCategoryName} from '../../../../i18n/displayNames';
import {moveInOrder, placeActiveOrder, type OrderMove} from '../../../../domain/categoryOrder';
import type {CategoryData, CategoryKind} from '../../../../domain/types';
import {useDialog} from '../../../../ui/context/DialogContext';
import {useTranslation} from 'react-i18next';
import {appendErrorLog, logRejection} from '../../../../platform/errorLog';
import {useIncomeCategories} from '../../../../ui/hooks/useIncomeCategories';

/** What decides the Archived list: the categories, and every table whose rows name one. */
const ARCHIVE_TABLES = ['categories', ...CATEGORY_USERS] as const;

export const useCategory = () => {
  const colors = useThemeColors();
  const dispatch = useAppDispatch();
  const {showDialog, showAlert} = useDialog();
  const {t} = useTranslation();
  const categories = useAppSelector(selectActiveCategories);
  // The income tab lists what this tier shows: one category without Pro (src/pro/projection.ts).
  const incomeView = useIncomeCategories();
  const incomeCategories = incomeView.listed;
  // Every category of each kind, archived ones included: the stored order covers them all.
  const allExpense = useAppSelector(selectCategoryData);
  const allIncome = useAppSelector(selectIncomeCategories);
  const userId = useAppSelector(selectUserId);
  const [refreshing, setRefreshing] = useState(false);
  // M14b: archived categories that an entry or plan still names, listed to be brought back (owner:
  // an unused one stays archived in storage, unlisted). Read on mount and after any write to
  // categories or to what names them, so one whose last entry goes drops off. Income ones only with
  // Pro: Free has one income category, and one brought back would be a second (src/pro/projection.ts).
  const [archivedCategories, setArchivedCategories] = useState<CategoryData[]>([]);
  const [archivedIncomeAll, setArchivedIncomeAll] = useState<CategoryData[]>([]);
  const readArchived = useCallback(() => {
    if (!userId) {
      return;
    }
    Promise.all([getArchivedCategoriesInUse(userId, 'expense'), getArchivedCategoriesInUse(userId, 'income')])
      .then(([expense, income]) => {
        setArchivedCategories(expense);
        setArchivedIncomeAll(income);
      })
      .catch((error: unknown) => appendErrorLog(error, false));
  }, [userId]);
  useEffect(() => {
    // Emits once at once (the first read), then after each write batch; writes in one tick read once.
    let pending: ReturnType<typeof setTimeout> | null = null;
    const subscription = observeTables(ARCHIVE_TABLES).subscribe(() => {
      pending ??= setTimeout(() => {
        pending = null;
        readArchived();
      }, 0);
    });
    return () => {
      subscription.unsubscribe();
      if (pending !== null) {
        clearTimeout(pending);
      }
    };
  }, [readArchived]);
  const archivedIncomeCategories = useMemo(
    () => (incomeView.complete ? archivedIncomeAll : []),
    [archivedIncomeAll, incomeView.complete],
  );

  useEffect(() => {
    if (!refreshing) return;

    void dispatch(fetchCategories()).finally(() => {
      setRefreshing(false);
    });
  }, [refreshing, dispatch]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
  }, []);

  const handleEdit = useCallback((categoryId: string) => {
    navigate('UpdateCategoryScreen', {categoryId});
  }, []);

  /** Moves a used category's entries and plans onto `intoId` and removes it, once the user agrees. */
  const mergeInto = useCallback(
    async (from: CategoryData, intoId: string, uses: number, kindList: readonly CategoryData[]) => {
      const into = kindList.find(category => category.id === intoId);
      if (!into) {
        return;
      }
      const confirmed = await showDialog({
        type: 'warning',
        message: t('categories.mergeConfirm', {
          count: uses,
          from: displayCategoryName(from.name, t),
          into: displayCategoryName(into.name, t),
        }),
        okLabel: t('categories.mergeOk'),
        cancelLabel: t('common.cancel'),
      });
      if (!confirmed) {
        return;
      }
      try {
        await mergeCategories(from.id, into.id);
      } catch (error) {
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('categories.mergeFailed')});
      }
      // A success shows through the session's category follower (store/followSession).
    },
    [showAlert, showDialog, t],
  );

  /**
   * Archives a category once the user agrees (M14b, as in 2.8): it leaves the lists entries are
   * picked from, its entries and figures stay, and Archived lists it to be brought back.
   * `message` says why archiving is offered (none: the plain question).
   */
  const archive = useCallback(
    async (
      category: CategoryData,
      message: string = t('categories.archiveConfirm', {name: displayCategoryName(category.name, t)}),
    ) => {
      const confirmed = await showDialog({
        type: 'warning',
        message,
        okLabel: t('categories.archiveOk'),
        cancelLabel: t('common.cancel'),
      });
      if (!confirmed) {
        return;
      }
      try {
        await softDeleteCategoryById(category.id);
      } catch (error) {
        if (error instanceof CategoryRuleError && error.rule === 'lastIncomeCategory') {
          await showAlert({type: 'info', message: t('categories.lastIncomeCategory')});
          return;
        }
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('categories.archiveFailed')});
      }
      // A success shows through the session's category follower (store/followSession).
    },
    [showAlert, showDialog, t],
  );

  /** The listed category of this id, and the list of its kind; undefined when it is not listed. */
  const listedCategory = useCallback(
    (categoryId: string): {category: CategoryData; kindList: readonly CategoryData[]} | undefined => {
      const kindList = categories.some(category => category.id === categoryId) ? categories : incomeCategories;
      const category = kindList.find(c => c.id === categoryId);
      return category ? {category, kindList} : undefined;
    },
    [categories, incomeCategories],
  );

  /** "Archive" from a row's actions. Without Pro the one income category stays, as with Delete. */
  const handleArchive = useCallback(
    async (categoryId: string) => {
      if (!incomeView.complete && incomeView.listed.some(category => category.id === categoryId)) {
        await showAlert({type: 'info', message: t('categories.lastIncomeCategory')});
        return;
      }
      const listed = listedCategory(categoryId);
      if (listed) {
        await archive(listed.category);
      }
    },
    [incomeView, listedCategory, archive, showAlert, t],
  );

  /** Brings an archived category back, once the user agrees. Refused while an active one has its name. */
  const handleUnarchive = useCallback(
    async (categoryId: string) => {
      const category = [...archivedCategories, ...archivedIncomeCategories].find(c => c.id === categoryId);
      if (!category) {
        return;
      }
      const name = displayCategoryName(category.name, t);
      const confirmed = await showDialog({
        type: 'warning',
        message: t('categories.unarchiveConfirm', {name}),
        okLabel: t('categories.unarchiveOk'),
        cancelLabel: t('common.cancel'),
      });
      if (!confirmed) {
        return;
      }
      try {
        await unarchiveCategory(categoryId);
      } catch (error) {
        if (error instanceof CategoryRuleError && error.rule === 'duplicateName') {
          await showAlert({type: 'info', message: t('categories.unarchiveNameTaken', {name})});
          return;
        }
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('categories.unarchiveFailed')});
      }
      // A success shows through the session's category follower (store/followSession).
    },
    [archivedCategories, archivedIncomeCategories, showAlert, showDialog, t],
  );

  const handleDelete = useCallback(
    async (categoryId: string) => {
      // Without Pro the listed income category is the only one there is to the user, whatever a
      // restored backup holds unlisted: it cannot go, exactly as the last one cannot.
      if (!incomeView.complete && incomeView.listed.some(category => category.id === categoryId)) {
        await showAlert({type: 'info', message: t('categories.lastIncomeCategory')});
        return;
      }
      const listed = listedCategory(categoryId);
      if (!listed) {
        return;
      }
      const {category, kindList} = listed;
      try {
        // Thesis P7: a name may go only when nothing names it. One that entries or plans use
        // asks where they should go, and is merged into that category (thesis section 4).
        const uses = await countCategoryUses(categoryId);
        if (uses > 0) {
          const others = kindList.filter(c => c.id !== categoryId);
          if (others.length === 0) {
            // Nothing to merge into: archiving keeps it all (M14b), never a dead end.
            await archive(category, t('categories.archiveNoOther', {name: displayCategoryName(category.name, t)}));
            return;
          }
          void SheetManager.show('category-merge-sheet', {
            payload: {
              name: displayCategoryName(category.name, t),
              uses,
              categories: others,
              onSelect: (intoId: string) => logRejection(mergeInto(category, intoId, uses, others)),
              // M14b: archiving instead keeps its entries where they are, and can be undone.
              onArchive: () => logRejection(archive(category)),
            },
          });
          return;
        }
        const confirmed = await showDialog({type: 'warning', message: t('category.deleteUnusedConfirm')});
        if (!confirmed) {
          return;
        }
        await softDeleteCategoryById(categoryId);
      } catch (error) {
        if (error instanceof CategoryRuleError && error.rule === 'lastIncomeCategory') {
          await showAlert({type: 'info', message: t('categories.lastIncomeCategory')});
          return;
        }
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('category.saveFailed')});
      }
      // A success shows through the session's category follower (store/followSession).
    },
    [incomeView, listedCategory, mergeInto, archive, showAlert, showDialog, t],
  );

  /** Move up, down or to the top among the visible (active) categories of its kind. */
  const handleMove = useCallback(
    async (kind: CategoryKind, categoryId: string, move: OrderMove) => {
      const all = kind === 'income' ? allIncome : allExpense;
      const ordered = moveInOrder(
        all.map(c => ({id: c.id, active: c.categoryStatus})),
        categoryId,
        move,
      );
      if (!ordered) {
        return;
      }
      try {
        await reorderCategories(userId, kind, ordered);
      } catch (error) {
        appendErrorLog(error, false);
        // Nothing changed in the database, so nothing is followed: read again to undo a dragged order on screen.
        void dispatch(fetchCategories());
        await showAlert({type: 'error', message: t('categories.reorderFailed')});
      }
    },
    [allIncome, allExpense, userId, dispatch, showAlert, t],
  );

  /** A drag's result: the active categories of `kind` in their new order. */
  const handleReorder = useCallback(
    async (kind: CategoryKind, activeOrder: string[]) => {
      const all = kind === 'income' ? allIncome : allExpense;
      const ordered = placeActiveOrder(
        all.map(c => ({id: c.id, active: c.categoryStatus})),
        activeOrder,
      );
      if (!ordered) {
        return;
      }
      try {
        await reorderCategories(userId, kind, ordered);
      } catch (error) {
        appendErrorLog(error, false);
        // Nothing changed in the database, so nothing is followed: read again to undo a dragged order on screen.
        void dispatch(fetchCategories());
        await showAlert({type: 'error', message: t('categories.reorderFailed')});
      }
    },
    [allIncome, allExpense, userId, dispatch, showAlert, t],
  );

  return {
    colors,
    refreshing,
    onRefresh,
    categories,
    incomeCategories,
    handleMove,
    handleReorder,
    handleEdit,
    handleDelete,
    handleArchive,
    handleUnarchive,
    archivedCategories,
    archivedIncomeCategories,
  };
};
