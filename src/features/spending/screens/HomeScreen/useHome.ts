import {useCallback, useEffect, useMemo, useState} from 'react';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useMonthView} from '../../../../ui/hooks/useMonthView';
import {useUserName} from '../../../../ui/hooks/useUserName';
import {useAppDispatch, useAppSelector} from '../../../../store/hooks';
import {
  fetchExpensesByMonth,
  selectExpenseData,
  selectMonthRefunds,
  selectRefundedByExpense,
} from '../../../../store/slices/expenseDataSlice';
import {fetchIncomesByMonth, selectIncomes} from '../../../../store/slices/incomeDataSlice';
import {selectIncomeCategories} from '../../../../store/slices/categoryDataSlice';
import {useIncomeCategories} from '../../../../ui/hooks/useIncomeCategories';
import type {CategoryData, CategoryRef} from '../../../../domain/types';
import type {IncomeListInput} from '../../listRows';
import {useMonthGaps} from '../../hooks/useMonthGaps';
import {useAccountNames} from '../../hooks/useAccountNames';
import {useCommitments} from '../../../../ui/hooks/useCommitments';
import {useComingUp, useComingUpActions} from '../../../../ui/hooks/useComingUp';
import {useProFeature} from '../../../../ui/hooks/useProFeature';
import {billsInBudget} from '../../../../domain/commitments';

const toRef = ({id, name, icon, color}: CategoryData): CategoryRef => ({id, name, icon, color});

/**
 * Home: the month (useMonthView: which month, its totals and budget), the
 * month's list, and pull-to-refresh. Grouped by what the screen draws; it
 * returned 24 flat fields, some never read (audit 2026-11-08 §5). The session
 * (user, currency, categories) is loaded by the app shell
 * (store/bootstrapSession), not here.
 */
export const useHome = () => {
  const dispatch = useAppDispatch();
  const {userName} = useUserName();
  const {month, totals, budget} = useMonthView();
  const {yearMonth} = month;
  // Pro: the month's Value change and Unexplained, beside Money in and Kept (thesis S4).
  const gaps = useMonthGaps(month.period);
  // Pro, this month: the recurring expenses still to come, a plan in no total (thesis P6).
  const comingUpOn = useProFeature('recurring') && month.isCurrent;
  const {due} = useCommitments(comingUpOn);
  const dueSpent = useMemo(() => due.filter(item => item.target === 'expense'), [due]);
  const comingUp = useComingUp(dueSpent, comingUpOn);
  const comingUpActions = useComingUpActions();
  // Pro: each row says its account after its category (board a-home).
  const accountNames = useAccountNames();

  // The shown month's own slot: another month fetched elsewhere never lands here.
  const transactions = useAppSelector(state => selectExpenseData(state, yearMonth));
  const refunds = useAppSelector(state => selectMonthRefunds(state, yearMonth));
  const refundedByExpense = useAppSelector(state => selectRefundedByExpense(state, yearMonth));
  // The month's money in (round three, the thesis: Home shows every flow of the month), each
  // under the category this tier draws it with: its own with Pro, the one category without.
  const incomeRows = useAppSelector(state => selectIncomes(state, yearMonth));
  const incomeCategories = useAppSelector(selectIncomeCategories);
  const {oneCategory} = useIncomeCategories();
  const incomes = useMemo((): IncomeListInput[] => {
    const byId = new Map(incomeCategories.map(category => [category.id, category]));
    return incomeRows.map(income => {
      const category = oneCategory ?? byId.get(income.categoryId);
      return {income, category: category ? toRef(category) : undefined};
    });
  }, [incomeRows, incomeCategories, oneCategory]);

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
  }, []);
  useEffect(() => {
    if (!refreshing) {
      return;
    }
    void Promise.all([dispatch(fetchExpensesByMonth(yearMonth)), dispatch(fetchIncomesByMonth(yearMonth))]).finally(
      () => {
        setRefreshing(false);
      },
    );
  }, [dispatch, refreshing, yearMonth]);

  return {
    colors: useThemeColors(),
    userName,
    refresh: {refreshing, onRefresh},
    month,
    totals,
    budget,
    gaps,
    comingUp: {
      rows: comingUp.rows,
      total: billsInBudget(dueSpent),
      // Any rule at all, paused or not due this month: Coming up must stay reachable (REC-4).
      hasRules: comingUp.rules.length > 0,
      ...comingUpActions,
    },
    // In stored order: TransactionList orders and groups them (listSort.arrangeRows), once.
    list: {transactions, refunds, refundedByExpense, incomes, accountNames},
  };
};
