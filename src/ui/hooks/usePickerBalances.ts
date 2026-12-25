import {useEffect, useState} from 'react';
import {useAppSelector} from '../../store/hooks';
import {selectUserId} from '../../store/slices/userIdSlice';
import {getNetWorth} from '../../data/services/netWorthService';
import {todayIsoDay} from '../../domain/dates';
import {appendErrorLog} from '../../platform/errorLog';

/**
 * Today's balance of every account, read once when the account picker opens
 * grouped without balances of its own (CU3): read on opening, not on every
 * visit to a form. Until it lands, or if it fails, the rows show no figure.
 */
export const usePickerBalances = (enabled: boolean): ReadonlyMap<string, number> | undefined => {
  const userId = useAppSelector(selectUserId);
  const [balances, setBalances] = useState<ReadonlyMap<string, number> | undefined>(undefined);
  useEffect(() => {
    if (!enabled || !userId) {
      return;
    }
    let live = true;
    getNetWorth(userId, todayIsoDay())
      .then(worth => {
        if (live) {
          setBalances(new Map(worth.accounts.map(account => [account.accountId, account.balance])));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [enabled, userId]);
  return balances;
};
