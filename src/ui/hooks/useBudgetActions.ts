import {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {selectUserId} from '../../store/slices/userIdSlice';
import {fetchBudgetsByMonth} from '../../store/slices/budgetDataSlice';
import {
  clearBudgetForMonth,
  deleteMonthOverride,
  stopRecurringBudgetFrom,
  upsertBudget,
} from '../../data/services/budgetService';
import type {BudgetMonthKey, BudgetScope} from '../../domain/types';
import {useDialog} from '../context/DialogContext';
import {useReportFailure} from './useReportFailure';

const scopeFor = (categoryId?: string): BudgetScope =>
  categoryId ? {budgetType: 'category', categoryId} : {budgetType: 'monthly'};

/**
 * Save / remove handlers for the budget sheet, shared by Reports and Settings.
 *
 * Both screens used to carry their own copies; the Reports copy had no error
 * handling at all, so a failed write closed the sheet and the budget was
 * simply not there afterwards, with nothing recorded anywhere (B5).
 *
 * Remove asks a question the old code never did: a recurring budget removed
 * from October used to vanish from every month, including the ones already
 * lived through. Now the user picks "this month only" or "from this month on",
 * and the past keeps its numbers (B3).
 */
export const useBudgetActions = (yearMonth: string, monthLabel: string) => {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const userId = useAppSelector(selectUserId);
  const {showChoice} = useDialog();

  const reportFailure = useReportFailure('settings.budgetSaveFailed');

  const handleBudgetSave = useCallback(
    async (amount: number, everyMonth: boolean, categoryId?: string) => {
      if (!userId) {
        await reportFailure(
          new Error('Cannot save the budget: the user id is empty (user not loaded, or the user row is missing)'),
        );
        return;
      }
      const monthKey: BudgetMonthKey = everyMonth ? {kind: 'recurring', start: yearMonth} : {kind: 'month', yearMonth};
      try {
        await upsertBudget(userId, amount, monthKey, scopeFor(categoryId));
        // A month-only save on top of a recurring budget must beat it, which the
        // month-specific row does by itself. A recurring save from this month
        // must also replace any month-only override sitting on this month.
        if (everyMonth) {
          await deleteMonthOverride(userId, yearMonth, scopeFor(categoryId));
        }
      } catch (error) {
        // The first write may have landed; show what the database holds now.
        void dispatch(fetchBudgetsByMonth(yearMonth));
        await reportFailure(error);
        return;
      }
      void dispatch(fetchBudgetsByMonth(yearMonth));
    },
    [userId, yearMonth, dispatch, reportFailure],
  );

  const handleBudgetRemove = useCallback(
    async (isRecurring: boolean, categoryId?: string) => {
      if (!userId) {
        await reportFailure(
          new Error('Cannot save the budget: the user id is empty (user not loaded, or the user row is missing)'),
        );
        return;
      }
      let everyMonth = false;
      if (isRecurring) {
        // Two options and a Cancel (F11, B4). Cancel and a dismiss (backdrop,
        // back) remove nothing: a stray tap is not a choice.
        const choice = await showChoice({
          type: 'warning',
          message: t('sheets.removeRecurringPrompt', {month: monthLabel}),
          options: [
            {key: 'month', label: t('sheets.removeThisMonthOnly')},
            {key: 'onward', label: t('sheets.removeFromMonth', {month: monthLabel})},
          ],
          cancelLabel: t('common.cancel'),
        });
        if (choice === null) {
          return;
        }
        everyMonth = choice === 'onward';
      }
      try {
        if (everyMonth) {
          await stopRecurringBudgetFrom(userId, yearMonth, scopeFor(categoryId));
        } else {
          await clearBudgetForMonth(userId, yearMonth, scopeFor(categoryId));
        }
      } catch (error) {
        await reportFailure(error);
        return;
      }
      void dispatch(fetchBudgetsByMonth(yearMonth));
    },
    [userId, yearMonth, monthLabel, dispatch, showChoice, t, reportFailure],
  );

  return {handleBudgetSave, handleBudgetRemove};
};
