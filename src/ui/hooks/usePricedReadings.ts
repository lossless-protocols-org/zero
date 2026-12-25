import {useEffect, useMemo, useState} from 'react';
import {useAppSelector} from '../../store/hooks';
import {selectUserId} from '../../store/slices/userIdSlice';
import {hasEntriesBetween, type AccountBalance} from '../../data/services/netWorthService';
import {isPricedType} from '../../domain/accounts';
import {formatDate} from '../../domain/dates';
import {appendErrorLog} from '../../platform/errorLog';

/**
 * Thesis S7 for the priced accounts among `accounts`: for each one counted
 * at least once, whether any entry is dated after that count and on or
 * before today. Read again whenever the balances are read again.
 */
export const usePricedReadings = (accounts: readonly AccountBalance[] | undefined): ReadonlyMap<string, boolean> => {
  const userId = useAppSelector(selectUserId);
  const [since, setSince] = useState<ReadonlyMap<string, boolean>>(new Map());
  const counted = useMemo(
    () => (accounts ?? []).filter(account => isPricedType(account.type) && account.anchorDate !== null),
    [accounts],
  );
  useEffect(() => {
    if (!userId || counted.length === 0) {
      return;
    }
    let live = true;
    const today = formatDate(undefined);
    Promise.all(
      counted.map(async account => {
        // anchorDate is not null: `counted` keeps only accounts counted at least once.
        const entries = await hasEntriesBetween(userId, account.accountId, account.anchorDate ?? today, today);
        return [account.accountId, entries] as const;
      }),
    )
      .then(pairs => {
        if (live) {
          setSince(new Map(pairs));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, counted]);
  return since;
};
