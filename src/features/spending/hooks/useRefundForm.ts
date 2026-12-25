import {useCallback, useEffect, useMemo, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import type {ExpenseWithCategory} from '../../../domain/types';
import {
  RefundRuleError,
  createRefund,
  deleteRefund,
  getRefundsByExpense,
  updateRefund,
} from '../../../data/services/refundService';
import {createAmountSchema, expenseDescriptionSchema} from '../../../i18n/validationSchema';
import {getISODateTime, todayIsoDay} from '../../../domain/dates';
import {refundableRemainder, netSpent} from '../../../domain/periodMath';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {useUndo} from '../../../ui/context/UndoContext';
import {refundDeletedWords} from '../../../ui/undoWords';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import type {RefundData} from '../../../domain/types';
import {getExpenseAccountId} from '../../../data/services/expenseService';
import {useEntryAccount} from '../../../ui/hooks/useEntryAccount';
import {countsInBalance, getAccountBalance} from '../../../data/services/netWorthService';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {fromMoneyUnits, toMoneyUnits} from '../../../domain/money';

/**
 * The balance of the account the money goes back to once this refund is saved
 * (the after-line), as the save will leave it (S-008, ruling A1; Move money's
 * balanceAfterMove is the same rule for a move). A refund a count holds leaves
 * the balance as it is. `original` is the refund being edited when it is on
 * this account: today's balance already holds it, unless a count held it. In
 * money units, so no float drift.
 * @internal Used by the hook below; tests check it alone.
 */
export const balanceAfterRefund = (
  balance: number,
  value: number,
  counts: boolean,
  original: {amount: number; counts: boolean} | null,
): number =>
  fromMoneyUnits(
    toMoneyUnits(balance) - (original?.counts ? toMoneyUnits(original.amount) : 0) + (counts ? toMoneyUnits(value) : 0),
  );

/**
 * State and save for "Got money back" on one expense (R12). `refundId` edits
 * an existing refund. The remainder shown and checked here leaves the
 * edited refund out; the service checks the same bounds again on write.
 */
export const useRefundForm = (expense: ExpenseWithCategory, refundId?: string) => {
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  const {showAlert} = useDialog();
  const currencyCode = useAppSelector(selectCurrencyCode);
  const [refunds, setRefunds] = useState<RefundData[] | null>(null);
  /** The refunds could not be read, or the one to edit is gone: nothing can be saved (B105). */
  const [unreadable, setUnreadable] = useState<'failed' | 'missing' | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getISODateTime());
  const [note, setNote] = useState('');
  const [hasInteracted, setHasInteracted] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    getRefundsByExpense(expense.id)
      .then(list => {
        if (!live) {
          return;
        }
        const editing = refundId ? list.find(r => r.id === refundId) : undefined;
        if (refundId && !editing) {
          // Deleted on another screen: opening it as a new refund would save a second one.
          setUnreadable('missing');
          return;
        }
        setRefunds(list);
        if (editing) {
          setAmount(String(editing.amount));
          setDate(editing.date);
          setNote(editing.note);
        }
      })
      .catch((error: unknown) => {
        appendErrorLog(error, false);
        // Never an empty list: with it an edit read as a new refund, and what is left as the whole
        // expense (B105). The screen says it could not be read.
        if (live) {
          setUnreadable('failed');
        }
      });
    return () => {
      live = false;
    };
  }, [expense.id, refundId]);

  const editing = refunds?.find(r => r.id === refundId);
  // Pro's account row: a refund starts on its expense's account (the service's own default) and
  // keeps its own when edited; another account is sent only when the user picks one.
  const [expenseAccountId, setExpenseAccountId] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    getExpenseAccountId(expense.id)
      .then(id => {
        if (live) {
          setExpenseAccountId(id);
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [expense.id]);
  const account = useEntryAccount(editing?.accountId ?? expenseAccountId);
  // Pro (board a-refund): the account's balance once this money is back, for the after-line.
  const userId = useAppSelector(selectUserId);
  const backToId = account.selected?.id;
  const [backToBalance, setBackToBalance] = useState<number | null>(null);
  useEffect(() => {
    if (!backToId || !userId) {
      setBackToBalance(null);
      return;
    }
    let live = true;
    getAccountBalance(userId, backToId, todayIsoDay())
      .then(found => {
        if (live) {
          setBackToBalance(found.balance);
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, backToId]);
  // S-008 (ruling A1): whether a count holds this refund (and the one being edited) on that account,
  // with the inputs it was read for: an answer for another day or account is never used.
  const [held, setHeld] = useState<{readFor: string; counts: boolean; originalCounts: boolean} | null>(null);
  const day = date.slice(0, 10);
  const editedId = editing?.id;
  const editedDate = editing?.date;
  const editedMadeAt = editing?.createdAt;
  /** The refund being edited, when it is on the account the money goes back to: the balance may hold it. */
  const editedHere = editing !== undefined && editing.accountId === backToId;
  const heldInputs = JSON.stringify([userId, backToId ?? null, day, editedId ?? null, editedHere]);
  useEffect(() => {
    if (!userId || !backToId) {
      return;
    }
    let live = true;
    const today = todayIsoDay();
    // An edit keeps when the row was made; a new refund is made now.
    const made = editedMadeAt ?? Date.now();
    (async () => {
      const counts = await countsInBalance(userId, backToId, {date: day, createdAt: made}, today);
      const originalCounts =
        editedHere && editedDate !== undefined
          ? await countsInBalance(userId, backToId, {date: editedDate, createdAt: made}, today)
          : false;
      if (live) {
        setHeld({readFor: heldInputs, counts, originalCounts});
      }
      // Not read: the after-line names no balance rather than assuming the refund counts.
    })().catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, backToId, day, editedDate, editedMadeAt, editedHere, heldInputs]);
  const heldNow = held?.readFor === heldInputs ? held : null;
  const others = useMemo(() => (refunds ?? []).filter(r => r.id !== refundId), [refunds, refundId]);
  const remainder = refundableRemainder(expense.amount, netSpent(others, []));
  // F3 (ZERO_2.8.md: "amount prefilled with what is still refundable"): a new refund starts at
  // the remainder, once the refunds are read, and only while the field is still empty.
  const prefill = refunds !== null && !refundId && remainder > 0 ? String(remainder) : null;
  useEffect(() => {
    if (prefill !== null) {
      setAmount(current => (current === '' ? prefill : current));
    }
  }, [prefill]);

  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const value = Number(amount);
  const schemaIssues = amountSchema.issues(value);
  const exceeds = Number.isFinite(value) && value > remainder;
  // Too much is said as it is typed: Save turns off at once, and on Android a hidden keyboard
  // leaves the field focused, so waiting for blur left Save off with no reason (G triage 2026-11-29).
  // The schema's own issues (empty, zero) still wait for the field to lose focus.
  const amountErrors = [
    ...(hasInteracted ? schemaIssues.map(issue => issue.message) : []),
    ...(exceeds ? [t('refund.exceedsExpense', {amount: formatAmount(remainder)})] : []),
  ];
  // Positive and within the currency's limits (schema), and no more than is left. An old note is
  // held to the length its field shows as wrong (B146).
  const isValid = refunds !== null && schemaIssues.length === 0 && !exceeds && expenseDescriptionSchema.isValid(note);

  const messageFor = useCallback(
    (error: unknown): string => {
      if (error instanceof RefundRuleError) {
        switch (error.rule) {
          case 'exceedsExpense':
            return t('refund.exceedsExpense', {amount: formatAmount(remainder)});
          case 'beforeExpense':
            return t('refund.beforeExpense');
          case 'amountNotPositive':
            return t('refund.amountNotPositive');
          default:
            return t('refund.saveFailed');
        }
      }
      return t('refund.saveFailed');
    },
    [t, formatAmount, remainder],
  );

  const save = useCallback(async () => {
    if (!isValid || saving) {
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateRefund(editing.id, {amount: value, date, note: note.trim(), accountId: account.chosen});
      } else {
        await createRefund(expense.id, {amount: value, date, note: note.trim(), accountId: account.chosen});
      }
    } catch (error) {
      if (!(error instanceof RefundRuleError)) {
        appendErrorLog(error, false);
      }
      setSaving(false);
      await showAlert({type: 'error', message: messageFor(error)});
      return;
    }
    setSaving(false);
    leaveSaved();
  }, [isValid, saving, editing, value, date, note, account.chosen, expense.id, showAlert, messageFor]);

  // R5, owner ruling D-N: one refund is a single entry, so no confirm. The delete waits behind
  // the app's undo strip, which names it and shows on the screen this one goes back to.
  const {offer} = useUndo();
  const remove = useCallback(async () => {
    if (!editing) {
      return;
    }
    const id = editing.id;
    offer({
      // C13, F48: the strip names the money back and its entry, not the entry as if it were gone.
      ...refundDeletedWords(t, expense.title, formatAmount(editing.amount)),
      hides: id,
      commit: () => deleteRefund(id),
      onFailed: async error => {
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('refund.deleteFailed')});
      },
      leaving: true,
    });
    leaveSaved();
  }, [editing, expense.title, offer, showAlert, t, formatAmount]);

  // F2: an amount that cannot be saved (above what is left, or not a valid amount) has no
  // preview: "falls by ₹300" under "more than is left" read as if it would happen.
  const previewable = Number.isFinite(value) && value > 0 && schemaIssues.length === 0 && !exceeds;
  /** The balance of the account it goes back to after this save; null without Pro or until read (S-008). */
  const balanceAfter =
    backToBalance === null || heldNow === null || !previewable
      ? null
      : balanceAfterRefund(
          backToBalance,
          value,
          heldNow.counts,
          editing && editedHere ? {amount: editing.amount, counts: heldNow.originalCounts} : null,
        );

  return {
    account,
    balanceAfter,
    /** The amount as typed, when it can be saved (for the after-line); null otherwise (F2). */
    value: previewable ? value : null,
    loaded: refunds !== null,
    unreadable,
    editing: Boolean(editing),
    /** The refund being edited was saved with a note: its field stays while the note is retyped (B145). */
    hadNote: Boolean(editing?.note),
    remainder,
    amount,
    setAmount,
    date,
    setDate,
    note,
    setNote,
    amountErrors,
    onAmountBlur: () => setHasInteracted(true),
    isValid,
    saving,
    save,
    remove,
  };
};
