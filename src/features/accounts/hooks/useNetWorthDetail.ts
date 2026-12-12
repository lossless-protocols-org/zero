import {useEffect, useState} from 'react';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {getAccountPeriod} from '../../../data/services/netWorthService';
import {isPricedType} from '../../../domain/accounts';
import {formatDate, shiftIsoDay} from '../../../domain/dates';
import {appendErrorLog} from '../../../platform/errorLog';
import {useNetWorth} from '../../../ui/hooks/useNetWorth';
import {usePeopleUnits} from '../../../ui/hooks/usePeopleUnits';
import {usePricedReadings} from '../../../ui/hooks/usePricedReadings';
import {useCurrentPeriod} from '../../../ui/hooks/useMonthStartDay';

/** One priced account's value change over the month so far (board a-networth: "Mutual funds +₹242"). */
export interface ValueChangePart {
  accountId: string;
  name: string;
  amount: number;
}

/**
 * Everything the Net worth screen shows (board a-networth): net worth today
 * with every account's balance and every person's (people are owed-side
 * accounts, read from the one source Debts reads, NEW-17), why it changed
 * this month (thesis Result 4) with the value change of each priced
 * account, and S7 for the priced ones.
 */
export const useNetWorthDetail = () => {
  const userId = useAppSelector(selectUserId);
  const {worth, since, failed} = useNetWorth(true);
  const entriesSince = usePricedReadings(worth?.accounts);
  const monthStart = useCurrentPeriod().start;
  const [valueParts, setValueParts] = useState<ValueChangePart[]>([]);
  /** Each person's balance today in units: above zero they owe you. */
  const peopleUnits = usePeopleUnits();

  useEffect(() => {
    if (!userId || !worth) {
      return;
    }
    let live = true;
    const today = formatDate(undefined);
    const after = shiftIsoDay(monthStart, -1);
    const priced = worth.accounts.filter(account => isPricedType(account.type));
    Promise.all(
      priced.map(async account => ({
        accountId: account.accountId,
        name: account.name,
        amount: (await getAccountPeriod(userId, account.accountId, after, today)).revaluations,
      })),
    )
      .then(parts => {
        if (live) {
          setValueParts(parts.filter(part => part.amount !== 0));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, worth, monthStart]);

  return {worth, since, failed, peopleUnits, valueParts, entriesSince, monthStart};
};
