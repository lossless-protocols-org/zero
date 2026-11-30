import {useCallback, useEffect, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {getAccountById, type AccountRecord} from '../../../data/services/accountService';
import {acceptCheckpoint, previewCheckpoint, type CheckpointPreview} from '../../../data/services/checkpointService';
import {getAccountCounts, hasEntriesBetween, type AccountCount} from '../../../data/services/netWorthService';
import {formatDate, getISODateTime, isIsoDay, toDayKey} from '../../../domain/dates';
import {goBack} from '../../../platform/navigationUtils';
import {useFreshWhileFocused} from '../../../ui/hooks/useFreshWhileFocused';
import {POSITION_TABLES} from '../../../ui/hooks/useNetWorth';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {parseSignedAmount} from '../accountCopy';
import {normalizeSignedAmountInput} from '../../../domain/amountInput';
import {isOwedType, isPricedType} from '../../../domain/accounts';

/**
 * Check balance, or Update value on a priced account (boards a-count,
 * a-value): what zero says the account held at the end of a day, what the
 * owner counts, and the gap in words, kept as Unexplained or as value change
 * (thesis Rule 3). The entries are never changed. The gap shown is worked
 * out again when saving, against the rows as they are then.
 */
export const useReconcile = (accountId: string) => {
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const userId = useAppSelector(selectUserId);
  const [account, setAccount] = useState<AccountRecord | null>(null);
  const [lastCount, setLastCount] = useState<AccountCount | null>(null);
  const [entriesSince, setEntriesSince] = useState(false);
  const [countDays, setCountDays] = useState<string[]>([]);
  const [balance, setBalanceText] = useState('');
  // The user's own decimal mark, shown as it will be read (world review W5).
  const setBalance = useCallback((text: string) => setBalanceText(normalizeSignedAmountInput(text)), []);
  const [pickerDate, setPickerDate] = useState(getISODateTime());
  const [derived, setDerived] = useState<number | null>(null);
  const [preview, setPreview] = useState<CheckpointPreview | null>(null);
  const [saving, setSaving] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    let live = true;
    getAccountById(accountId)
      .then(found => {
        if (live) {
          setAccount(found);
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [accountId]);

  // A card or a loan: the owner types what is owed, as the statement prints it, and the sign is
  // ours to apply. Asking for a minus sign turned debts into savings with one missed key (UX revamp v2).
  const owes = account !== null && isOwedType(account.type);
  const priced = account !== null && isPricedType(account.type);
  const typed = balance.trim() === '' ? Number.NaN : parseSignedAmount(balance);
  const value = owes ? -typed : typed;
  const day = toDayKey(pickerDate);
  // Worked out again when the screen comes back into view, or the rows change under it.
  const [freshness, setFreshness] = useState(0);
  const refresh = useCallback(() => setFreshness(n => n + 1), []);
  useFreshWhileFocused(refresh, POSITION_TABLES);

  useEffect(() => {
    if (!userId) {
      return;
    }
    let live = true;
    const today = formatDate(undefined);
    getAccountCounts(userId, accountId)
      .then(async counts => {
        const last = [...counts].reverse().find(count => count.date <= today) ?? null;
        const since = last ? await hasEntriesBetween(userId, accountId, last.date, today) : false;
        if (live) {
          setLastCount(last);
          setEntriesSince(since);
          setCountDays(counts.map(count => count.date));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, accountId, freshness]);

  useEffect(() => {
    // Every change of input makes any read still in flight stale, the invalid ones included.
    const mine = ++request.current;
    setPreview(null);
    if (!userId || !isIsoDay(day)) {
      setDerived(null);
      return;
    }
    // What zero says is shown before anything is typed; the gap once a number is.
    const counted = Number.isFinite(value);
    previewCheckpoint(userId, accountId, counted ? value : 0, day)
      .then(next => {
        if (mine === request.current) {
          setDerived(next.derived);
          setPreview(counted ? next : null);
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
  }, [userId, accountId, value, day, freshness]);

  const isValid = account !== null && Number.isFinite(value) && isIsoDay(day);

  // A starting count dated before the "as of" day, or before a later count, does not set the
  // balance from then on: that later count still stands, and finds the difference (IOS-4).
  const laterCount = preview?.starting
    ? ([account?.openingDate, ...countDays]
        .filter((later): later is string => typeof later === 'string' && later > day)
        .sort()[0] ?? null)
    : null;

  const save = useCallback(async () => {
    if (!isValid || saving || !isIsoDay(day)) {
      return;
    }
    setSaving(true);
    try {
      await acceptCheckpoint(userId, {accountId, balance: value, date: day, note: ''});
    } catch (error) {
      appendErrorLog(error, false);
      setSaving(false);
      await showAlert({type: 'error', message: t('accounts.reconcileFailed')});
      return;
    }
    setSaving(false);
    goBack();
  }, [isValid, saving, day, userId, accountId, value, showAlert, t]);

  return {
    account,
    owes,
    priced,
    lastCount,
    entriesSince,
    balance,
    setBalance,
    pickerDate,
    setPickerDate,
    day,
    derived,
    preview,
    /** A starting count only: the day of the count after it that still stands, or null when none does. */
    laterCount,
    /** The balance once saved, as typed with its sign. */
    value,
    isValid,
    saving,
    save,
  };
};
