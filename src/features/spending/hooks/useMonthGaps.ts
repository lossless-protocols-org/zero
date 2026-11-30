import {useCallback, useRef, useState} from 'react';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {getGapTotals, type GapTotals} from '../../../data/services/netWorthService';
import type {WatchedTable} from '../../../data/services/tableChanges';
import {lastDayOf, type Period} from '../../../domain/period';
import {appendErrorLog} from '../../../platform/errorLog';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {useProFeature} from '../../../ui/hooks/useProFeature';

// A gap is a count less the balance its entries give, so any entry on an account can change it.
const TABLES: readonly WatchedTable[] = [
  'checkpoints',
  'accounts',
  'expenses',
  'refunds',
  'incomes',
  'transfers',
  'debts',
];

/**
 * The month's Value change and Unexplained totals, with gross Unexplained
 * (thesis S4 and S6 beside Home's Kept; board a-home). Pro only: without
 * accounts there are no counts, and the line is not shown (null).
 */
export const useMonthGaps = (period: Period): GapTotals | null => {
  const pro = useProFeature('accounts');
  const userId = useAppSelector(selectUserId);
  const [gaps, setGaps] = useState<GapTotals | null>(null);
  const request = useRef(0);
  const {start} = period;
  const last = lastDayOf(period);

  const read = useCallback(() => {
    if (!pro || !userId) {
      return;
    }
    const mine = ++request.current;
    getGapTotals(userId, start, last)
      .then(found => {
        if (mine === request.current) {
          setGaps(found);
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
  }, [pro, userId, start, last]);
  useFreshWhileFocused(read, TABLES);

  return pro ? gaps : null;
};
