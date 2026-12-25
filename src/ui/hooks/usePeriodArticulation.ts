import {useCallback, useRef, useState} from 'react';
import {useAppSelector} from '../../store/hooks';
import {selectUserId} from '../../store/slices/userIdSlice';
import {articulate, type PeriodArticulation} from '../../data/services/netWorthService';
import {appendErrorLog} from '../../platform/errorLog';
import {useFreshWhileFocused} from './useFreshWhileFocused';
import {useProFeature} from './useProFeature';
import {POSITION_TABLES} from './useNetWorth';

/**
 * Why net worth changed over the days `from` to `to` (thesis Result 4, S4,
 * S6), with Pro: Money in, Spent, Kept, Value change, Unexplained, gross
 * Unexplained, the change itself, and the moves between accounts. Null
 * without Pro (nothing is read) and until the read for these days lands:
 * never another period's figures under this one. `from` null: no period yet, nothing is read.
 */
export const usePeriodArticulation = (from: string | null, to: string | null): PeriodArticulation | null => {
  const pro = useProFeature('accounts');
  const userId = useAppSelector(selectUserId);
  const [loaded, setLoaded] = useState<{key: string; value: PeriodArticulation} | null>(null);
  const request = useRef(0);
  const key = `${userId}|${from}|${to}`;

  const read = useCallback(() => {
    const mine = ++request.current;
    if (!pro || !userId || from === null || to === null) {
      setLoaded(null);
      return;
    }
    articulate(userId, from, to)
      .then(value => {
        // Only the newest read lands: a slower, older period must not fill the screen.
        if (mine === request.current) {
          setLoaded({key, value});
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
  }, [pro, userId, from, to, key]);

  useFreshWhileFocused(read, POSITION_TABLES);
  return pro && from !== null && loaded?.key === key ? loaded.value : null;
};
