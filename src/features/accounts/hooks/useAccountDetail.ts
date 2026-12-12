import {useCallback, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {getAccountById} from '../../../data/services/accountService';
import {
  getAccountBalance,
  getAccountCounts,
  getAccountEntries,
  getAccountPeriod,
  hasEntriesBetween,
  hasEntriesUpTo,
} from '../../../data/services/netWorthService';
import {deleteCheckpoint} from '../../../data/services/checkpointService';
import {getRules} from '../../../data/services/recurringService';
import type {WatchedTable} from '../../../data/services/tableChanges';
import {formatDate, shiftIsoDay} from '../../../domain/dates';
import {isPricedType, sideOfType} from '../../../domain/accounts';
import type {IsoDay} from '../../../domain/types';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {useCurrentPeriod} from '../../../ui/hooks/useMonthStartDay';
import {POSITION_TABLES} from '../../../ui/hooks/useNetWorth';
// The person's read and the shown rows are shared with Free's person screen (D7).
import {readPersonView, shownOf, type AccountView} from '../../../ui/hooks/usePersonDetail';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {isOverdue, nextMoveInto, ruleLineOf} from '../../../ui/nextMove';

/** An owed account's next repayment or bill comes from its rule (D15), so a rule's write reads again too. */
const ACCOUNT_TABLES: readonly WatchedTable[] = [...POSITION_TABLES, 'recurring_rules'];

/** What the account screen shows: one account, or one person read as an account (thesis section 4). */
export type AccountTarget = {accountId: string} | {debtorId: string};

/** An account as its screen reads it: with its next bill or repayment when a rule repeats one (D15). */
export type AccountDetailView = AccountView & {
  nextMove?: string;
  /** The next move was due before today and was not paid: "Needs you", as Debts' row says (D11). */
  nextMoveOverdue?: boolean;
  /** F129: an account has a row or check dated before the period; a person's list says so itself. */
  hasOlder?: boolean;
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
  const formatAmount = useFormatAmount();
  const {showAlert, showDialog} = useDialog();
  const userId = useAppSelector(selectUserId);
  const monthStart = useCurrentPeriod().start;
  const [view, setView] = useState<AccountDetailView | null>(null);
  const [missing, setMissing] = useState(false);
  // NEW-4: a read that failed is not a record that is gone: the screen shows the data-error state.
  const [failed, setFailed] = useState(false);
  // Asked for once, the older rows are read with the rest on every refresh, so an edit shows.
  const [olderAsked, setOlderAsked] = useState(false);
  const request = useRef(0);
  const accountId = 'accountId' in target ? target.accountId : null;
  const debtorId = 'debtorId' in target ? target.debtorId : null;

  const readAccount = useCallback(
    async (id: string, today: IsoDay, after: string, withOlder: boolean): Promise<AccountDetailView | null> => {
      const found = await getAccountById(id);
      if (!found) {
        return null;
      }
      const priced = isPricedType(found.type);
      const side = sideOfType(found.type);
      const [balance, counts, period, entries, older, rules, hasOlder] = await Promise.all([
        getAccountBalance(userId, id, today),
        getAccountCounts(userId, id),
        getAccountPeriod(userId, id, priced ? null : after, today),
        getAccountEntries(userId, id, priced ? null : after, today),
        // A priced account already lists since the start.
        withOlder && !priced ? getAccountEntries(userId, id, null, after) : null,
        // D15: a card's bill or a loan's repayment that repeats is said under its figure.
        side === 'owed' ? getRules(userId) : null,
        // F129: counted, not read, so "Earlier entries" is offered only when there is something earlier.
        priced ? false : hasEntriesUpTo(userId, id, after),
      ]);
      const rule = rules === null ? undefined : nextMoveInto(rules, id);
      const lastCount = [...counts].reverse().find(count => count.date <= today) ?? null;
      const entriesSinceCount =
        priced && lastCount !== null ? await hasEntriesBetween(userId, id, lastCount.date, today) : false;
      return {
        name: found.name,
        type: found.type,
        side,
        priced,
        active: found.active,
        balance: balance.balance,
        lastCount,
        entriesSinceCount,
        period,
        after: priced ? null : after,
        entries: shownOf(entries, counts),
        older: older === null ? null : shownOf(older, counts),
        hasOlder,
        // As Debts' row says it (D11): "Bill was due 2 Dec" with a "Needs you" chip, not the words.
        nextMove:
          rule && found.active ? ruleLineOf(rule, found.type === 'card', today, t, formatAmount, 'tag') : undefined,
        nextMoveOverdue: rule !== undefined && found.active && isOverdue(rule, today),
      };
    },
    [userId, t, formatAmount],
  );

  const readPerson = useCallback(
    (id: string, today: IsoDay, after: string, withOlder: boolean): Promise<AccountView | null> =>
      readPersonView(userId, id, today, after, withOlder),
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
        setFailed(false);
        setMissing(next === null);
        setView(next);
      })
      .catch((error: unknown) => {
        appendErrorLog(error, false);
        if (mine === request.current) {
          setFailed(true);
        }
      });
  }, [userId, monthStart, accountId, debtorId, olderAsked, readAccount, readPerson]);

  useFreshWhileFocused(read, ACCOUNT_TABLES);

  const removeCheckpoint = useCallback(
    async (checkpointId: string) => {
      if (
        !(await showDialog({
          type: 'warning',
          tone: 'danger',
          message: t('accounts.removeCheckpointConfirm'),
          okLabel: t('accounts.removeCheckOk'),
        }))
      ) {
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
  const canShowOlder = view !== null && view.after !== null && view.hasOlder !== false;
  const showOlder = useCallback(() => setOlderAsked(true), []);

  return {view, missing, failed, accountId, debtorId, removeCheckpoint, canShowOlder, showOlder};
};
