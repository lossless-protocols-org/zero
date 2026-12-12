import {useCallback, useRef, useState} from 'react';
import {useAppSelector} from '../../store/hooks';
import {selectUserId} from '../../store/slices/userIdSlice';
import {getDebtorByDebtorId} from '../../data/services/debtorService';
import {
  getPersonEntries,
  getPersonPeriod,
  type AccountCount,
  type AccountEntry,
  type AccountPeriod,
} from '../../data/services/netWorthService';
import {formatDate, shiftIsoDay} from '../../domain/dates';
import type {AccountSide, AccountType} from '../../domain/accounts';
import type {IsoDay} from '../../domain/types';
import {appendErrorLog} from '../../platform/errorLog';
import {useFreshWhileFocused} from './useFreshWhileFocused';
import {useCurrentPeriod} from './useMonthStartDay';
import {POSITION_TABLES} from './useNetWorth';

/** An entry with what it did to the balance: for a count, its gap (0 for one set aside on its day). */
export interface ShownEntry {
  entry: AccountEntry;
  effect: number;
  count?: AccountCount;
}

/** One account, or one person read as an account (thesis section 4), as its screen shows it. */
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

/** Entries with their effect; a count's effect is its gap. */
export const shownOf = (entries: readonly AccountEntry[], counts: readonly AccountCount[]): ShownEntry[] => {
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
 * A person read as an owed-side account (board a-person): their balance
 * today (above zero they owe you), the month so far and every row with
 * them. It reads only the `debts` and `debtors` tables and the accounts the
 * rows went through, with no Pro check, so the one person screen serves
 * Free and Pro alike (D7). Null: the person is gone.
 */
export const readPersonView = async (
  userId: string,
  debtorId: string,
  today: IsoDay,
  after: string,
  withOlder: boolean,
): Promise<AccountView | null> => {
  const found = await getDebtorByDebtorId(debtorId);
  if (!found) {
    return null;
  }
  // Every row with them in one read (it reads them all either way), split at the period's start:
  // with nothing earlier the list says so at once, not behind an "Earlier entries" that finds none (F129).
  const [period, all] = await Promise.all([
    getPersonPeriod(userId, debtorId, after, today),
    getPersonEntries(userId, debtorId, '', today),
  ]);
  const entries = all.filter(entry => entry.date.slice(0, 10) > after);
  const earlier = all.filter(entry => entry.date.slice(0, 10) <= after);
  const older = withOlder || earlier.length === 0 ? earlier : null;
  return {
    name: found.title,
    type: null,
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
};

/**
 * One person for the person screen (D7: one screen for Free and Pro): the
 * view, whether the person is gone, and the rows before this month on ask.
 * Read again while focused whenever a position table changes.
 */
export const usePersonDetail = (debtorId: string) => {
  const userId = useAppSelector(selectUserId);
  const monthStart = useCurrentPeriod().start;
  const [view, setView] = useState<AccountView | null>(null);
  const [missing, setMissing] = useState(false);
  const [olderAsked, setOlderAsked] = useState(false);
  const request = useRef(0);

  const read = useCallback(() => {
    if (!userId) {
      return;
    }
    const mine = ++request.current;
    const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD
    readPersonView(userId, debtorId, today, shiftIsoDay(monthStart, -1), olderAsked)
      .then(next => {
        if (mine === request.current) {
          setMissing(next === null);
          setView(next);
        }
      })
      .catch((error: unknown) => {
        appendErrorLog(error, false);
        if (mine === request.current) {
          setMissing(true);
        }
      });
  }, [userId, monthStart, debtorId, olderAsked]);

  useFreshWhileFocused(read, POSITION_TABLES);

  const showOlder = useCallback(() => setOlderAsked(true), []);
  return {view, missing, canShowOlder: view !== null && view.after !== null, showOlder};
};
