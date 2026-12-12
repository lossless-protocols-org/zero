import {useCallback, useMemo} from 'react';
import {useAppDispatch, useAppSelector} from '../../store/hooks';
import {fetchExpensesByMonth, selectMonthTotals} from '../../store/slices/expenseDataSlice';
import {fetchIncomesByMonth, selectReceived} from '../../store/slices/incomeDataSlice';
import {fetchBudgetsByMonth, selectCurrentBudget} from '../../store/slices/budgetDataSlice';
import {selectUserId} from '../../store/slices/userIdSlice';
import {dayNumberIn, daysIn, daysSoFarIn, periodFor, type Period} from '../../domain/period';
import {budgetStatus} from '../../domain/budgetMath';
import {useCommitments} from './useCommitments';
import {useProFeature} from './useProFeature';
import {formatMonthLabel, getMonthNames} from '../../platform/dateFormat';
import {monthKeyNow} from '../../pro/monthStart';
import {useMonthStartDay} from './useMonthStartDay';
import {useMonthNavigation} from './useMonthNavigation';
import {useFreshWhileFocused, useToday} from './useFreshWhileFocused';
import {useUndo} from '../context/UndoContext';
import {MONTH_TABLES, takeMonthLoadedAtStart} from '../../store/startSession';
import {useAvailableYears} from './useAvailableYears';

/** The longest month name shown alone; a longer one (a long locale) takes the short form (as PeriodTitle). */
const TITLE_NAME_MAX = 10;

/** A month's names, as PeriodTitle draws it (P4-H7). */
export interface MonthTitle {
  /** "November 2026", or "7 Nov – 6 Dec" when months start on another day: always the spoken name. */
  label: string;
  /** The name alone ("November"); a month that starts on another day is named by its days. */
  name: string;
  /** "Nov 2026". */
  shortLabel: string;
  isCurrentYear: boolean;
  /** What the title shows: the name alone this year, else the short form. Every sentence that names the month uses it (F44). */
  shown: string;
}

/** The names of the month `period` covers (its key's year is its start's year). `currentYear`: the year of the month it is now. */
export const monthTitleOf = (period: Period, currentYear: number = Number(monthKeyNow().slice(0, 4))): MonthTitle => {
  const label = formatMonthLabel(period);
  const shortLabel = formatMonthLabel(period, 'monthYear');
  // A month that starts on another day is named by its days, which have no shorter form.
  const name =
    Number(period.start.slice(8, 10)) === 1 ? (getMonthNames()[Number(period.start.slice(5, 7)) - 1] ?? label) : label;
  const isCurrentYear = Number(period.start.slice(0, 4)) === currentYear;
  const shown = isCurrentYear && name.length <= TITLE_NAME_MAX ? name : shortLabel;
  return {label, name, shortLabel, isCurrentYear, shown};
};

/**
 * The month Home and Reports show, and how it stands: one hook for what both
 * screens built (audit 2026-11-08 §5). Groups, memoised, so a screen can memo
 * on them:
 * - `month`: which month, stepping and picking it;
 * - `totals`: spent (net of refunds, R2), entries, today's part, money back, money in;
 * - `budget`: the month against its budget (domain/budgetMath.budgetStatus), or null;
 * - `commitments`: with `withCommitments` (Home), what is still due this month
 *   (useCommitments, Pro), read once for the meter and the Coming up heading; else null.
 *
 * Reads the month's expenses, budgets and money in on focus, and again after
 * any write to what they come from while the screen is focused
 * (useFreshWhileFocused): rows carry joined category names, which other
 * screens edit. The one exception is the first focus after a cold start,
 * when App has just loaded this month (store/startSession).
 */
export const useMonthView = ({withCommitments = false}: {withCommitments?: boolean} = {}) => {
  const dispatch = useAppDispatch();
  const userId = useAppSelector(selectUserId);
  const nav = useMonthNavigation();
  const availableYears = useAvailableYears();
  const {yearMonth, isCurrentMonth, selectedYear, selectedMonthIndex} = nav;
  // The days this month covers: the calendar month, or from the user's month start day (P11).
  const monthStartDay = useMonthStartDay();
  const period = useMemo(() => periodFor(yearMonth, monthStartDay), [yearMonth, monthStartDay]);

  useFreshWhileFocused(
    useCallback(() => {
      if (userId && !takeMonthLoadedAtStart(yearMonth)) {
        void dispatch(fetchExpensesByMonth(yearMonth));
        void dispatch(fetchBudgetsByMonth(yearMonth));
        void dispatch(fetchIncomesByMonth(yearMonth));
      }
      // monthStartDay: the same key covers other days once the day changes, so the month is read again.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dispatch, userId, yearMonth, monthStartDay]),
    MONTH_TABLES,
  );

  // Today's key, not worked out inside the selector (it ran dayjs on every store dispatch). It moves
  // at midnight and on a return on a new day, and the screen redraws with it (B10, F109b).
  const today = useToday();
  // A delete waiting out its undo window is out of Spent, Money in and the meter at once, as it is out of the list (A6).
  const {hidden} = useUndo();
  const monthTotals = useAppSelector(state => selectMonthTotals(state, yearMonth, today, hidden));
  const received = useAppSelector(state => selectReceived(state, yearMonth, hidden));
  const budgetAmount = useAppSelector(state => selectCurrentBudget(state, yearMonth))?.amount;

  const todaySpent = isCurrentMonth ? monthTotals.today : 0;
  const totals = useMemo(
    () => ({
      spent: monthTotals.total,
      count: monthTotals.count,
      today: todaySpent,
      refunded: monthTotals.refunded,
      received,
    }),
    [monthTotals, todaySpent, received],
  );

  // Read now, not at import: "today" moves at midnight. Counted from the month's first day,
  // whichever day of the calendar that is.
  const dayOfMonth = dayNumberIn(period, today);
  const days = daysIn(period);
  // Pro: recurring expenses still to come this month are not free to spend (UX revamp v2).
  const recurringOn = useProFeature('recurring');
  // One read of what is due (NEW-9): the meter's bills and, for Home (`withCommitments`), its
  // Coming up heading, which needs no budget. Reports asks only with a budget, as before.
  const commitments = useCommitments(recurringOn && isCurrentMonth && (withCommitments || budgetAmount !== undefined));
  const {bills} = commitments;
  const budget = useMemo(
    () =>
      budgetAmount === undefined
        ? null
        : budgetStatus({
            budget: budgetAmount,
            spent: totals.spent,
            spentToday: totals.today,
            dayOfMonth,
            daysInMonth: days,
            isCurrentMonth,
            billsStillDue: bills,
          }),
    [budgetAmount, totals, dayOfMonth, days, isCurrentMonth, bills],
  );

  const month = useMemo(
    () => ({
      name: nav.selectedMonthName,
      /** "November 2026" in the locale's own order, or "7 Nov – 6 Dec" when months start on another day. */
      label: formatMonthLabel(period),
      /** What PeriodTitle shows (P4-H7): the name alone this year, else the short form; the label is said in full. */
      title: monthTitleOf(period, nav.currentYear),
      /** The days the month covers, `[start, next)`. */
      period,
      index: selectedMonthIndex,
      year: selectedYear,
      yearMonth,
      days,
      /** The days the daily average divides by: so far in the month under way, else all (REP-1). */
      daysSoFar: daysSoFarIn(period, today),
      isCurrent: isCurrentMonth,
      canGoForward: nav.canGoForward,
      availableYears,
      select: nav.handleMonthYearSelect,
      shift: nav.shiftMonth,
    }),
    [
      // selectedMonthName also changes with the language, which the label follows.
      nav.selectedMonthName,
      selectedMonthIndex,
      selectedYear,
      yearMonth,
      period,
      days,
      today,
      isCurrentMonth,
      nav.canGoForward,
      nav.currentYear,
      availableYears,
      nav.handleMonthYearSelect,
      nav.shiftMonth,
    ],
  );

  return {month, totals, budget, commitments: withCommitments ? commitments : null};
};
