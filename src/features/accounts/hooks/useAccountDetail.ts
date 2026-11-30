import {useCallback, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {getAccountById} from '../../../data/services/accountService';
import {getDebtorByDebtorId} from '../../../data/services/debtorService';
import {
  getAccountBalance,
  getAccountCounts,
  getAccountEntries,
  getAccountPeriod,
  getPersonEntries,
  getPersonPeriod,
  hasEntriesBetween,
  type AccountCount,
  type AccountEntry,
  type AccountPeriod,
} from '../../../data/services/netWorthService';
import {deleteCheckpoint} from '../../../data/services/checkpointService';
import {formatDate, shiftIsoDay} from '../../../domain/dates';
import {isPricedType, sideOfType, type AccountSide, type AccountType} from '../../../domain/accounts';
import type {IsoDay} from '../../../domain/types';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {useCurrentPeriod} from '../../../ui/hooks/useMonthStartDay';
import {POSITION_TABLES} from '../../../ui/hooks/useNetWorth';

/** What the account screen shows: one account, or one person read as an account (thesis section 4). */
export type AccountTarget = {accountId: string} | {debtorId: string};

/** An entry with what it did to the balance: for a count, its gap (0 for one set aside on its day). */
export interface ShownEntry {
  entry: AccountEntry;
  effect: number;
  count?: AccountCount;
}

export interface AccountView {
  name: string;
  /** The stored type; null for a person. */
  type: AccountType | null;
  side: AccountSide;
  priced: boolean;
  active: boolean;
  balance: number;
  /** The latest standing count on or before today, with its gap; null: never checked. */
  lastCount: AccountCount | null;
  /** Thesis S7: an entry is dated after the last count (read for priced accounts only). */
  entriesSinceCount: boolean;
  /** This month so far, or since the start for a priced account. */
  period: AccountPeriod;
  /** The day before the period's first day; null: since the start. */
  after: string | null;
  entries: ShownEntry[];
  /** The rows dated on or before `after`, newest first, once asked for (audit H4); null: not asked. */
  older: ShownEntry[] | null;
}

const shownOf = (entries: readonly AccountEntry[], counts: readonly AccountCount[]): ShownEntry[] => {
  const byId = new Map(counts.map(count => [count.id, count]));
  return entries.map(entry => {
    if (entry.kind !== 'checkpoint') {
      return {entry, effect: entry.amount};
    }
    const count = byId.get(entry.id);
    return {entry, effect: count?.gap ?? 0, count};
  });
};

/**
 * One account or one person (boards a-account, a-card, a-priced, a-person):
 * the balance today with its word, the last count and whether it matched, the
 * month so far (since the start for a priced account) as the account of its
 * change (thesis F7), and its entries. A person has no counts: every row
 * with them is a move through one of your accounts.
 */
export const useAccountDetail = (target: AccountTarget) => {
  const {t} = useTranslation();
  const {showAlert, showDialog} = useDialog();
  const userId = useAppSelector(selectUserId);
  const monthStart = useCurrentPeriod().start;
  const [view, setView] = useState<AccountView | null>(null);
  const [missing, setMissing] = useState(false);
  // Asked for once, the older rows are read with the rest on every refresh, so an edit shows.
  const [olderAsked, setOlderAsked] = useState(false);
  const request = useRef(0);
  const accountId = 'accountId' in target ? target.accountId : null;
  const debtorId = 'debtorId' in target ? target.debtorId : null;

  const readAccount = useCallback(
    async (id: string, today: IsoDay, after: string, withOlder: boolean): Promise<AccountView | null> => {
      const found = await getAccountById(id);
      if (!found) {
        return null;
      }
      const priced = isPricedType(found.type);
      const [balance, counts, period, entries, older] = await Promise.all([
        getAccountBalance(userId, id, today),
        getAccountCounts(userId, id),
        getAccountPeriod(userId, id, priced ? null : after, today),
        getAccountEntries(userId, id, priced ? null : after, today),
        // A priced account already lists since the start.
        withOlder && !priced ? getAccountEntries(userId, id, null, after) : null,
      ]);
      const lastCount = [...counts].reverse().find(count => count.date <= today) ?? null;
      const entriesSinceCount =
        priced && lastCount !== null ? await hasEntriesBetween(userId, id, lastCount.date, today) : false;
      return {
        name: found.name,
        type: found.type,
        side: sideOfType(found.type),
        priced,
        active: found.active,
        balance: balance.balance,
        lastCount,
        entriesSinceCount,
        period,
        after: priced ? null : after,
        entries: shownOf(entries, counts),
        older: older === null ? null : shownOf(older, counts),
      };
    },
    [userId],
  );

  const readPerson = useCallback(
    async (id: string, today: IsoDay, after: string, withOlder: boolean): Promise<AccountView | null> => {
      const found = await getDebtorByDebtorId(id);
      if (!found) {
        return null;
      }
      const [period, entries, older] = await Promise.all([
        getPersonPeriod(userId, id, after, today),
        getPersonEntries(userId, id, after, today),
        // '' sorts before every day: every row up to the end of `after`.
        withOlder ? getPersonEntries(userId, id, '', after) : null,
      ]);
      return {
        name: found.title,
        type: null,
        // Every person is on the owed side (design §1A.1).
        side: 'owed',
        priced: false,
        active: true,
        balance: period.end,
        lastCount: null,
        entriesSinceCount: false,
        period,
        after,
        entries: shownOf(entries, []),
        older: older === null ? null : shownOf(older, []),
      };
    },
    [userId],
  );

  const read = useCallback(() => {
    if (!userId) {
      return;
    }
    const mine = ++request.current;
    const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD
    const after = shiftIsoDay(monthStart, -1);
    const reading =
      accountId !== null
        ? readAccount(accountId, today, after, olderAsked)
        : readPerson(debtorId ?? '', today, after, olderAsked);
    reading
      .then(next => {
        if (mine !== request.current) {
          return;
        }
        setMissing(next === null);
        setView(next);
      })
      .catch((error: unknown) => {
        appendErrorLog(error, false);
        if (mine === request.current) {
          setMissing(true);
        }
      });
  }, [userId, monthStart, accountId, debtorId, olderAsked, readAccount, readPerson]);

  useFreshWhileFocused(read, POSITION_TABLES);

  const removeCheckpoint = useCallback(
    async (checkpointId: string) => {
      if (!(await showDialog({type: 'warning', message: t('accounts.removeCheckpointConfirm')}))) {
        return;
      }
      try {
        await deleteCheckpoint(checkpointId);
      } catch (error) {
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('accounts.deleteFailed')});
      }
    },
    [showAlert, showDialog, t],
  );

  /** Rows dated before the period exist to ask for: on a person and on an account that is not priced. */
  const canShowOlder = view !== null && view.after !== null;
  const showOlder = useCallback(() => setOlderAsked(true), []);

  return {view, missing, accountId, debtorId, removeCheckpoint, canShowOlder, showOlder};
};
