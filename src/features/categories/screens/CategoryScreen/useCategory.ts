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
  deleteUnusedCategoryById,
  mergeCategories,
  reorderCategories,
  unarchiveCategory,
  softDeleteCategoryById,
} from '../../../../data/services/categoryService';
import {SheetManager} from 'react-native-actions-sheet';
import {displayCategoryName} from '../../../../i18n/displayNames';
import {moveInOrder, placeActiveOrder, type OrderMove} from '../../../../domain/categoryOrder';
import type {CategoryData, CategoryKind} from '../../../../domain/types';
import {useDialog} from '../../../../ui/context/DialogContext';
import {useTranslation} from 'react-i18next';
import {appendErrorLog, logRejection} from '../../../../platform/errorLog';
import {useIncomeCategories} from '../../../../ui/hooks/useIncomeCategories';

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
  // M14b + C20 (owner, 2026-12-08): every archived category is listed to be brought back, used or
  // not, as the archive dialog promises; Delete on an unused one removes it for good, so it is not
  // here. The store holds archived rows too and follows every category write (store/followSession).
  // Income ones only with Pro: Free has one income category, and one brought back would be a second.
  const archivedCategories = useMemo(() => allExpense.filter(category => !category.categoryStatus), [allExpense]);
  const archivedIncomeAll = useMemo(() => allIncome.filter(category => !category.categoryStatus), [allIncome]);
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

  /**
   * The only income category the user has: it cannot go, and the reason is said before anything
   * is asked (B2). Without Pro the listed one is the only one there is to the user, whatever a
   * restored backup holds unlisted; with Pro, the last active one.
   */
  const isOnlyIncome = useCallback(
    (categoryId: string) =>
      incomeView.listed.some(category => category.id === categoryId) &&
      (!incomeView.complete || incomeView.listed.length <= 1),
    [incomeView],
  );

  /** "Archive" from a row's actions. Without Pro the one income category stays, as with Delete. */
  const handleArchive = useCallback(
    async (categoryId: string) => {
      if (isOnlyIncome(categoryId)) {
        await showAlert({type: 'info', message: t('categories.lastIncomeCategory')});
        return;
      }
      const listed = listedCategory(categoryId);
      if (listed) {
        await archive(listed.category);
      }
    },
    [isOnlyIncome, listedCategory, archive, showAlert, t],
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
      if (isOnlyIncome(categoryId)) {
        await showAlert({type: 'info', message: t('categories.lastIncomeCategory')});
        return;
      }
      const listed = listedCategory(categoryId);
      if (!listed) {
        return;
      }
      const {category, kindList} = listed;
      // Thesis P7: a name may go only when nothing names it. One that entries or plans use
      // asks where they should go, and is merged into that category (thesis section 4).
      const askWhereUsesGo = async (uses: number) => {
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
      };
      try {
        const uses = await countCategoryUses(categoryId);
        if (uses > 0) {
          await askWhereUsesGo(uses);
          return;
        }
        const confirmed = await showDialog({
          type: 'warning',
          tone: 'danger',
          message: t('category.deleteUnusedConfirm'),
          okLabel: t('category.deleteOk'),
        });
        if (!confirmed) {
          return;
        }
        // For good, not archived: a deleted category is never offered back under Archived (C20).
        await deleteUnusedCategoryById(categoryId);
      } catch (error) {
        if (error instanceof CategoryRuleError && error.rule === 'lastIncomeCategory') {
          await showAlert({type: 'info', message: t('categories.lastIncomeCategory')});
          return;
        }
        if (error instanceof CategoryRuleError && error.rule === 'inUse') {
          // An entry or plan named it while Delete was asked (a widget entry saved, say): nothing
          // was written, so ask where its entries go, as for any used category.
          try {
            await askWhereUsesGo(await countCategoryUses(categoryId));
          } catch (again) {
            appendErrorLog(again, false);
            await showAlert({type: 'error', message: t('category.saveFailed')});
          }
          return;
        }
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('category.saveFailed')});
      }
      // A success shows through the session's category follower (store/followSession).
    },
    [isOnlyIncome, listedCategory, mergeInto, archive, showAlert, showDialog, t],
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
