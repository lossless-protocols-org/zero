import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useAppDispatch, useAppSelector} from '../../../../store/hooks';
import type {RouteProp} from '@react-navigation/native';
import {useFreshWhileFocused} from '../../../../ui/hooks/useFreshWhileFocused';
import {useCallback, useMemo, useRef, useState} from 'react';
import {fetchExpensesByCategory, selectFilteredPeriod} from '../../../../store/slices/expenseDataSlice';
import {selectUserId} from '../../../../store/slices/userIdSlice';
import type {HomeStackParamList} from '../../../../navigation/types';
import {DEFAULTS} from '../../../../domain/sanitize';
import {netSpent} from '../../../../domain/periodMath';
import {useUndo} from '../../../../ui/context/UndoContext';
import {shownSpending} from '../../../../ui/pendingView';
import {periodFor, rangePeriod} from '../../../../domain/period';
import type {ExpenseWithCategory, RefundListRow} from '../../../../domain/types';
import {selectCategoryData} from '../../../../store/slices/categoryDataSlice';
import {useTranslation} from 'react-i18next';
import {displayCategoryName} from '../../../../i18n/displayNames';
import {useMonthStartDay} from '../../../../ui/hooks/useMonthStartDay';
import {formatDisplayDate, formatMonthLabel} from '../../../../platform/dateFormat';
import {getAllExpensesByCategoryAndMonth} from '../../../../data/services/expenseService';
import {
  getRefundedAmountsByCategoryAndMonth,
  getRefundRowsByCategoryAndMonth,
} from '../../../../data/services/refundService';
import {appendErrorLog} from '../../../../platform/errorLog';

export type CategoryTransactionRouteProp = RouteProp<HomeStackParamList, 'CategoryTransactionScreen'>;

interface RangeRows {
  key: string;
  expenses: ExpenseWithCategory[];
  refunds: RefundListRow[];
  refundedByExpense: Record<string, number>;
}

const NO_EXPENSES: ExpenseWithCategory[] = [];
const NO_REFUNDS: RefundListRow[] = [];
const NO_REFUNDED: Record<string, number> = {};

export const useCategoryTransaction = (route: CategoryTransactionRouteProp) => {
  const dispatch = useAppDispatch();
  const colors = useThemeColors();
  const {t} = useTranslation();
  const userId = useAppSelector(selectUserId);

  const {categoryId} = route.params;
  // A month (Reports, Home) or any two days (Reports' custom range).
  const range = 'range' in route.params ? route.params.range : null;
  const yearMonth = 'yearMonth' in route.params ? route.params.yearMonth : '';
  // This category's month only: until it lands, nothing rather than the day screen's rows (one shared slot).
  const monthRows = useAppSelector(state => selectFilteredPeriod(state, {kind: 'category', categoryId, yearMonth}));
  // Name, colour and icon come from the store, not the route, so an edit made
  // meanwhile shows here (M19). The list holds soft-deleted categories too.
  const category = useAppSelector(state => selectCategoryData(state).find(c => c.id === categoryId));
  const categoryName = category ? displayCategoryName(category.name, t) : '';
  const categoryColor = category?.color ?? DEFAULTS.color;
  const categoryIcon = category?.icon;
  // The category's month is the user's month (P11): "November 2026", or "7 Nov – 6 Dec".
  const monthStartDay = useMonthStartDay();
  const rangeFrom = range?.from ?? null;
  const rangeTo = range?.to ?? null;
  const period = useMemo(
    () => (rangeFrom && rangeTo ? rangePeriod(rangeFrom, rangeTo) : periodFor(yearMonth, monthStartDay)),
    [rangeFrom, rangeTo, yearMonth, monthStartDay],
  );
  const monthLabel =
    rangeFrom && rangeTo
      ? t('reports.rangeLabel', {from: formatDisplayDate(rangeFrom, 'date'), to: formatDisplayDate(rangeTo, 'date')})
      : formatMonthLabel(period);

  // A range's rows are this screen's own: they never enter the month slots Home and Reports read.
  const [rangeRows, setRangeRows] = useState<RangeRows | null>(null);
  const request = useRef(0);
  const rangeKey = `${userId}|${categoryId}|${period.start}|${period.next}`;

  useFreshWhileFocused(
    useCallback(() => {
      if (!rangeFrom) {
        void dispatch(fetchExpensesByCategory({categoryId, yearMonth}));
        return;
      }
      const mine = ++request.current;
      Promise.all([
        getAllExpensesByCategoryAndMonth(userId, categoryId, period),
        getRefundRowsByCategoryAndMonth(userId, categoryId, period),
        getRefundedAmountsByCategoryAndMonth(userId, categoryId, period),
      ])
        .then(([expenses, refunds, refundedByExpense]) => {
          // Only the newest read lands.
          if (mine === request.current) {
            setRangeRows({key: rangeKey, expenses, refunds, refundedByExpense});
          }
        })
        .catch((error: unknown) => appendErrorLog(error, false));
      // period: the same key covers other days once the month start day changes, so it is read again.
    }, [dispatch, categoryId, yearMonth, period, rangeFrom, userId, rangeKey]),
    ['expenses', 'refunds', 'categories'],
  );

  const current = rangeRows?.key === rangeKey ? rangeRows : null;
  const transactions = rangeFrom ? (current?.expenses ?? NO_EXPENSES) : monthRows.expenses;
  const refunds = rangeFrom ? (current?.refunds ?? NO_REFUNDS) : monthRows.refunds;
  const refundedByExpense = rangeFrom ? (current?.refundedByExpense ?? NO_REFUNDED) : monthRows.refundedByExpense;

  // Net of those refunds (R2). A delete waiting out its undo window is out of the figure and the count at
  // once, as it is out of the list (ruling A6, I-400).
  const {hidden} = useUndo();
  const shown = useMemo(() => shownSpending(transactions, refunds, hidden), [transactions, refunds, hidden]);
  const totalAmount = useMemo(() => netSpent(shown.expenses, shown.refunds), [shown]);
  const entryCount = shown.expenses.length + shown.refunds.length;

  return {
    refunds,
    refundedByExpense,
    colors,
    transactions,
    totalAmount,
    entryCount,
    categoryName,
    categoryColor,
    categoryIcon,
    monthLabel,
    categoryId,
    // A range's list belongs to no month: a deletion there re-reads through the table watch.
    yearMonth: rangeFrom ? undefined : yearMonth,
  };
};
