import {useCallback, useMemo, useRef, useState} from 'react';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectIncomes} from '../../../store/slices/incomeDataSlice';
import {copyIncomesFromMonth, countCopyableIncomes} from '../../../data/services/incomeService';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {useMonthStartDay} from '../../../ui/hooks/useMonthStartDay';
import {useProFeature} from '../../../ui/hooks/useProFeature';
import {appendErrorLog} from '../../../platform/errorLog';
import {periodFor, shiftPeriodKey, type Period} from '../../../domain/period';
import type {WatchedTable} from '../../../data/services/tableChanges';

const INCOME_TABLES: readonly WatchedTable[] = ['incomes', 'recurring_rules'];

/**
 * "Same as last month? Copy" for the month Home shows (moved from the Money
 * tab in round three: money in is a flow, so it is entered and seen on
 * Home). Offered only when this month has no money in yet and the month
 * before had some to copy (with Pro, not what a live recurring rule makes
 * on its own day). Read while Home is focused and again after a write to the
 * incomes or the rules.
 */
export const useCopyLastMonthIncome = (
  yearMonth: string,
): {
  /** The month to copy from, or null when there is nothing to offer. */
  from: Period | null;
  /** Copies last month's money in onto the first day of this month; false when it failed. */
  copy: () => Promise<boolean>;
} => {
  const userId = useAppSelector(selectUserId);
  const incomes = useAppSelector(state => selectIncomes(state, yearMonth));
  const monthStartDay = useMonthStartDay();
  const period = useMemo(() => periodFor(yearMonth, monthStartDay), [yearMonth, monthStartDay]);
  const previous = useMemo(() => periodFor(shiftPeriodKey(yearMonth, -1), monthStartDay), [yearMonth, monthStartDay]);
  // Kept with the month it was read for: a late answer for another month never shows.
  const [lastMonthHad, setLastMonthHad] = useState<{start: string; had: boolean} | null>(null);
  const latest = useRef(0);
  // With Pro, rules post their own money in, so a copy leaves out what a live rule makes (the service's rule).
  const rulesRun = useProFeature('recurring');
  useFreshWhileFocused(
    useCallback(() => {
      if (!userId) {
        return;
      }
      const request = ++latest.current;
      // Offered only when the copy would copy something: the same rows copyIncomesFromMonth takes.
      countCopyableIncomes(userId, previous, {rulesRun})
        .then(count => {
          if (request === latest.current) {
            setLastMonthHad({start: previous.start, had: count > 0});
          }
        })
        .catch((error: unknown) => appendErrorLog(error, false));
    }, [userId, previous, rulesRun]),
    INCOME_TABLES,
  );

  // With Pro a copy keeps its account; without it every copy is a new entry on the default (3.0).
  const keepAccounts = useProFeature('accounts');
  const copy = useCallback(async (): Promise<boolean> => {
    try {
      await copyIncomesFromMonth(userId, previous, period, {keepAccounts, rulesRun});
    } catch (error) {
      appendErrorLog(error, false);
      return false;
    }
    return true; // the copied entries show through Home's own read of the month
  }, [userId, previous, period, keepAccounts, rulesRun]);

  const offered = incomes.length === 0 && lastMonthHad?.start === previous.start && lastMonthHad.had;
  return {from: offered ? previous : null, copy};
};
