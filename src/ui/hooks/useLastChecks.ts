import {useEffect, useMemo, useState} from 'react';
import {useAppSelector} from '../../store/hooks';
import {selectUserId} from '../../store/slices/userIdSlice';
import {getAccountCounts, type AccountBalance} from '../../data/services/netWorthService';
import {formatDate} from '../../domain/dates';
import {appendErrorLog} from '../../platform/errorLog';

/** What a list row knows of an account's last check: still reading, never checked (null), or its day. */
export type LastCheck = string | null | undefined;

/**
 * The day each of `accounts` was last checked, read from the same counts the
 * account's own screen reads (getAccountCounts: the latest on or before
 * today). An opening balance is not a check (ruling A7): an account that has
 * only its opening says "Never checked" on Money and Debts as on its screen.
 * An account the balance never anchored was never checked and is not read.
 * Undefined until its read lands, so a row never shows a word it then takes back.
 */
export const useLastChecks = (accounts: readonly AccountBalance[] | undefined) => {
  const userId = useAppSelector(selectUserId);
  const [checked, setChecked] = useState<ReadonlyMap<string, string | null>>(new Map());
  const anchored = useMemo(() => (accounts ?? []).filter(account => account.anchorDate !== null), [accounts]);

  useEffect(() => {
    if (!userId || anchored.length === 0) {
      return;
    }
    let live = true;
    const today = formatDate(undefined);
    // Each account on its own: one that cannot be read (deleted since the list was read) is logged
    // and shows no word, and never blanks the others.
    Promise.all(
      anchored.map(async (account): Promise<readonly [string, string | null] | null> => {
        try {
          const counts = await getAccountCounts(userId, account.accountId);
          const last = [...counts].reverse().find(count => count.date <= today);
          return [account.accountId, last?.date ?? null];
        } catch (error) {
          appendErrorLog(error, false);
          return null;
        }
      }),
    )
      .then(pairs => {
        if (live) {
          setChecked(new Map(pairs.filter(pair => pair !== null)));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, anchored]);

  return useMemo(
    () =>
      (account: AccountBalance): LastCheck =>
        account.anchorDate === null ? null : checked.get(account.accountId),
    [checked],
  );
};
