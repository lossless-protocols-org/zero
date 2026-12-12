import {useCallback, useEffect, useMemo, useState} from 'react';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useMonthView} from '../../../../ui/hooks/useMonthView';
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
import {useComingUp} from '../../../../ui/hooks/useComingUp';
import {selectUserName} from '../../../../store/slices/userNameSlice';
import {DEFAULT_USER_NAME} from '../../../../i18n/displayNames';
import {useProFeature} from '../../../../ui/hooks/useProFeature';
import {foldByRule} from '../../../../domain/commitments';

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
  const {month, totals, budget, commitments} = useMonthView({withCommitments: true});
  const {yearMonth} = month;
  // Pro: the month's Value change and Unexplained, beside Money in and Kept (thesis S4).
  const gaps = useMonthGaps(month.period);
  // Pro, this month: the recurring expenses still to come, a plan in no total (thesis P6). The
  // same read as the meter's bills (NEW-9), so the heading and the meter never disagree.
  const comingUpOn = useProFeature('recurring') && month.isCurrent;
  const due = commitments?.due;
  // One row per rule with its sum ("Milk, 3 more times"), as Coming up draws it (H5).
  const dueSpent = useMemo(() => foldByRule((due ?? []).filter(item => item.target === 'expense')), [due]);
  const comingUp = useComingUp(dueSpent, comingUpOn);
  // Pro: each row says its account after its category (board a-home).
  const accountNames = useAccountNames();

  // The name the person gave, for Home's greeting; '' when none (blank, or the stored placeholder).
  const storedName = useAppSelector(selectUserName).trim();
  const userName = storedName === DEFAULT_USER_NAME ? '' : storedName;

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
    // Home lists none of them (owner walk 2026-12-12): it keeps one way into Coming up, which needs
    // to know only whether anything is coming and what the spending bills come to.
    comingUp: {
      count: comingUp.rows.length,
      // The spending bills (billsInBudget): the meter's figure, from the same read (H3).
      total: commitments?.bills ?? 0,
      // Any rule at all, paused or not due this month: Coming up must stay reachable (REC-4). Only
      // in the current month: a past month kept the rules read before, and drew the heading at ₹0 (H6).
      hasRules: comingUpOn && comingUp.rules.length > 0,
    },
    // In stored order: TransactionList orders and groups them (listSort.arrangeRows), once.
    list: {transactions, refunds, refundedByExpense, incomes, accountNames},
  };
};
