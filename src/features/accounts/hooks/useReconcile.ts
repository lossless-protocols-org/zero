import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {createAmountSchema} from '../../../i18n/validationSchema';
import {getAccountById, type AccountRecord} from '../../../data/services/accountService';
import {
  acceptCheckpoint,
  deleteCheckpoint,
  getCheckpoint,
  previewCheckpoint,
  reviseCheckpoint,
  type CheckpointPreview,
} from '../../../data/services/checkpointService';
import {getAccountCounts, hasEntriesBetween, type AccountCount} from '../../../data/services/netWorthService';
import {formatDate, getISODateTime, isIsoDay, toDayKey} from '../../../domain/dates';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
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
 *
 * Given `checkpointId` (A1: a check's row was tapped), the form opens on
 * that check, saves over it in one write, and can remove it.
 */
export const useReconcile = (accountId: string, checkpointId?: string) => {
  const {t} = useTranslation();
  const {showAlert, showDialog} = useDialog();
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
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
  const editing = checkpointId !== undefined;
  // B161: whether the check being edited says the card or loan owes you (null until it is read; false
  // when it is gone). Such a count opens as "-300", so its field must take the minus it shows.
  const [openedInCredit, setOpenedInCredit] = useState<boolean | null>(null);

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
  // Editing a check: its count and day, the count typed as Check balance shows it (owed: as printed).
  useEffect(() => {
    if (!userId || checkpointId === undefined || account === null) {
      return;
    }
    let live = true;
    getCheckpoint(userId, checkpointId)
      .then(found => {
        if (!live) {
          return;
        }
        if (found) {
          setBalanceText(String(isOwedType(account.type) ? -found.balance : found.balance));
          setPickerDate(`${found.date}T12:00:00`);
        }
        setOpenedInCredit(found !== null && isOwedType(account.type) && found.balance > 0);
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, checkpointId, account]);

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
          // The check being edited is not a later count of itself.
          setCountDays(counts.filter(count => count.id !== checkpointId).map(count => count.date));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, accountId, freshness, checkpointId]);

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
    previewCheckpoint(userId, accountId, counted ? value : 0, day, checkpointId)
      .then(next => {
        if (mine === request.current) {
          setDerived(next.derived);
          setPreview(counted ? next : null);
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
  }, [userId, accountId, value, day, freshness, checkpointId]);

  // B162: as the move and money-in forms refuse it, with the reason under the field: more decimals
  // than the currency has, or over the limit. A balance may be nothing or below zero, so its size is
  // what is checked, and the "at least" rule is not asked of zero.
  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const amountError =
    Number.isFinite(typed) && typed !== 0 ? amountSchema.issues(Math.abs(typed))[0]?.message : undefined;
  const isValid = account !== null && Number.isFinite(value) && amountError === undefined && isIsoDay(day);

  // A count dated before a later count does not set the balance from then on: that later count
  // still stands, and finds the difference (IOS-4). A starting count also stops at the "as of" day;
  // any other past-day check stops at the next check after it (F151).
  const laterCount = preview
    ? ([preview.starting ? account?.openingDate : undefined, ...countDays]
        .filter((later): later is string => typeof later === 'string' && later > day)
        .sort()[0] ?? null)
    : null;

  // B110 (as useAccountForm, M7): `saving` is render state, so two taps in one frame both read it as
  // false (two checks, or back twice). The ref holds at once; released only on a failure.
  const savingRef = useRef(false);
  const save = useCallback(async () => {
    if (!isValid || savingRef.current || !isIsoDay(day)) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      if (checkpointId === undefined) {
        await acceptCheckpoint(userId, {accountId, balance: value, date: day, note: ''});
      } else {
        await reviseCheckpoint(userId, checkpointId, {balance: value, date: day});
      }
    } catch (error) {
      appendErrorLog(error, false);
      savingRef.current = false;
      setSaving(false);
      await showAlert({type: 'error', message: t('accounts.reconcileFailed')});
      return;
    }
    setSaving(false);
    leaveSaved();
  }, [isValid, day, userId, accountId, checkpointId, value, showAlert, t]);

  /** Editing: "Remove this check" asks first; the account is worked out from the entries again. */
  const remove = useCallback(async () => {
    if (checkpointId === undefined) {
      return;
    }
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
      return;
    }
    leaveSaved();
  }, [checkpointId, showDialog, showAlert, t]);

  return {
    account,
    owes,
    priced,
    /** The count field takes a minus: a held balance may be below zero, and so may an edited check in credit (B161). */
    signedField: !owes || openedInCredit === true,
    /** The field can mount on the right keyboard (F119): the account is read, and the edited check too. */
    fieldReady: account !== null && (!editing || openedInCredit !== null),
    lastCount,
    entriesSince,
    balance,
    setBalance,
    pickerDate,
    setPickerDate,
    day,
    derived,
    preview,
    /** The day of the count after this one that still stands (the "as of" day too, for a starting count), or null. */
    laterCount,
    /** The balance once saved, as typed with its sign. */
    value,
    /** Why the count turns Save off, shown under its field (B162); none while it is fine. */
    amountError,
    isValid,
    saving,
    save,
    /** A check opened from its row (A1): saved over in place, and removable. */
    editing,
    remove,
  };
};
