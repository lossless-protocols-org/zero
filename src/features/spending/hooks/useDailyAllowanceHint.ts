import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useAppDispatch, useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {fetchBudgetsByMonth, selectCurrentBudget} from '../../../store/slices/budgetDataSlice';
import {getAllowanceSpend} from '../../../data/services/periodSummaryService';
import {budgetStatus} from '../../../domain/budgetMath';
import {toDayKey, todayIsoDay} from '../../../domain/dates';
import {dayNumberIn, daysIn, periodFor, periodHas, periodKeyOf} from '../../../domain/period';
import {monthKeyNow} from '../../../pro/monthStart';
import {useMonthStartDay} from '../../../ui/hooks/useMonthStartDay';
import {fromMoneyUnits, toMoneyUnits} from '../../../domain/money';
import {appendErrorLog} from '../../../platform/errorLog';
import {useCommitments} from '../../../ui/hooks/useCommitments';
import {useProFeature} from '../../../ui/hooks/useProFeature';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import type {WatchedTable} from '../../../data/services/tableChanges';

/** What the day's spend is read from. */
const SPEND_TABLES: readonly WatchedTable[] = ['expenses', 'refunds'];

interface DailyAllowanceHintInput {
  /** The entry's date (ISO). */
  createdAt: string;
  /** The amount typed so far. */
  amount: string;
  /** The saved row when editing, so its own amount is not counted twice. */
  original?: {amount: number; date: string};
}

/**
 * The "daily budget · left today" line under the amount: what Home's meter
 * will say ("Today ₹X left") once this entry is saved (F1): budgetStatus over
 * the month with the entry in it, less the recurring bills still due (Pro).
 * Null without a budget for the entry's month, and for an entry dated any
 * day but today, which has no "today" to speak of. Informational only; never
 * blocks saving.
 */
export const useDailyAllowanceHint = ({createdAt, amount, original}: DailyAllowanceHintInput) => {
  const dispatch = useAppDispatch();
  const userId = useAppSelector(selectUserId);
  // Once per date, not per keystroke in the amount: the day key (domain/dates, the app's one day rule) and its month.
  const expenseDateStr = useMemo(() => toDayKey(createdAt), [createdAt]);
  // The month the entry belongs to, as the user's month start day cuts it (P11), and its days.
  const monthStartDay = useMonthStartDay();
  const expenseYearMonth = periodKeyOf(expenseDateStr, monthStartDay);
  const period = useMemo(() => periodFor(expenseYearMonth, monthStartDay), [expenseYearMonth, monthStartDay]);
  // Null until this month's budgets land: never the month another screen fetched.
  const currentBudget = useAppSelector(state => selectCurrentBudget(state, expenseYearMonth));

  useEffect(() => {
    void dispatch(fetchBudgetsByMonth(expenseYearMonth));
  }, [dispatch, expenseYearMonth]);

  // The day's spend and the spend before it come from periodSummaryService,
  // the one place spending is figured from the database (audit §4.1).
  //
  // The spend is kept with the read it came from. A failed read, or one still
  // running for a newly picked date, leaves no figure, and the hint shows
  // nothing: zero spent would have read as the whole daily budget "left
  // today", a confident wrong number (audit 2026-11-08 §3.12).
  const readKey = `${userId}|${period.start}|${expenseDateStr}`;
  const [monthSpend, setMonthSpend] = useState<{key: string; daySpend: number; spentBeforeDay: number} | null>(null);
  const latest = useRef(0);
  // On focus and after every write to the rows while the form shows: a refund saved from this
  // form (Got money back) changes the day's spend, and the line must say so on return (F84).
  useFreshWhileFocused(
    useCallback(() => {
      const request = ++latest.current;
      getAllowanceSpend(userId, period, expenseDateStr)
        .then(({spentOnDay, spentBeforeDay}) => {
          if (request === latest.current) {
            setMonthSpend({key: readKey, daySpend: spentOnDay, spentBeforeDay});
          }
        })
        .catch(error => {
          // Informational only (the daily-allowance hint); never blocks saving.
          appendErrorLog(error, false);
          if (request === latest.current) {
            setMonthSpend(null);
          }
        });
    }, [readKey, userId, period, expenseDateStr]),
    SPEND_TABLES,
  );

  // Only an entry dated today in the month under way has a "today" (F1).
  const isToday = expenseDateStr === todayIsoDay() && expenseYearMonth === monthKeyNow();
  // The bills Home's meter takes off (Pro, recurring): read only when the hint can show.
  const {bills} = useCommitments(useProFeature('recurring') && isToday && currentBudget !== null);

  const originalAmount = original?.amount ?? 0;
  const originalDate = original?.date ?? '';
  return useMemo(() => {
    if (!isToday || !currentBudget || monthSpend?.key !== readKey) {
      return null;
    }

    // When editing, the stored amount is inside the read spend only where the
    // stored row is: on the entry's day, or earlier in the same month. Take it
    // out of that figure alone, so the amount in the input is not counted
    // twice; an entry moved here from another month or a later day was never
    // in it. Exact money units throughout (R10).
    const originalDay = originalDate ? toDayKey(originalDate) : '';
    const originalUnits = toMoneyUnits(originalAmount);
    const onEntryDayUnits = originalDay === expenseDateStr ? originalUnits : 0;
    const beforeDayUnits =
      originalDay !== '' && periodHas(period, originalDay) && originalDay < expenseDateStr ? originalUnits : 0;
    const otherSpendTodayUnits = Math.max(toMoneyUnits(monthSpend.daySpend) - onEntryDayUnits, 0);
    const spentBeforeUnits = Math.max(toMoneyUnits(monthSpend.spentBeforeDay) - beforeDayUnits, 0);
    const enteredAmount = Number.parseFloat(amount);
    const enteredUnits = Number.isFinite(enteredAmount) ? toMoneyUnits(enteredAmount) : 0;
    const spentTodayUnits = otherSpendTodayUnits + enteredUnits;

    // The month as Home will show it once this entry is saved: the same function, the same bills.
    const status = budgetStatus({
      budget: currentBudget.amount,
      spent: fromMoneyUnits(spentBeforeUnits + spentTodayUnits),
      spentToday: fromMoneyUnits(spentTodayUnits),
      // Counted from the month's first day, whichever day of the calendar that is.
      dayOfMonth: dayNumberIn(period, expenseDateStr),
      daysInMonth: daysIn(period),
      isCurrentMonth: true,
      billsStillDue: bills,
    });

    return {dailyBudget: status.dailyBudget, dailyRemaining: status.dailyLeft, exceeded: status.dailyLeft < 0};
  }, [
    isToday,
    currentBudget,
    readKey,
    bills,
    period,
    expenseDateStr,
    monthSpend,
    amount,
    originalAmount,
    originalDate,
  ]);
};
