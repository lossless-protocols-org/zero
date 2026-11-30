import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import type {AccountSummary} from '../../../data/services/accountService';
import {getNetWorth, getPersonBalances} from '../../../data/services/netWorthService';
import {
  TransferRuleError,
  createTransfer,
  deleteTransfer,
  getTransferById,
  updateTransfer,
  type TransferData,
} from '../../../data/services/transferService';
import {createDebt} from '../../../data/services/debtService';
import {createAmountSchema, expenseDescriptionSchema} from '../../../i18n/validationSchema';
import {displayAccountName} from '../../../i18n/displayNames';
import {getISODateTime, isIsoDay, shiftIsoDay, toDayKey, todayIsoDay} from '../../../domain/dates';
import {firstIndexOnOrAfter, occurrence, type Cadence} from '../../../domain/recurrence';
import {sideOfType, type AccountSide} from '../../../domain/accounts';
import {BORROW, LEND} from '../../../domain/debtType';
import {goBack} from '../../../platform/navigationUtils';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {useProFeature} from '../../../ui/hooks/useProFeature';
import {saveRepeating} from '../../../ui/hooks/useRepeat';

/** One end of a move: an account on Money or Debts, or a person (a `debtors` row, thesis: an account). */
export interface MoveEnd {
  /** 'a:<accountId>' or 'p:<debtorId>'. */
  key: string;
  kind: 'account' | 'person';
  id: string;
  name: string;
  icon: string;
  color: string;
  side: AccountSide;
  /** An owed account that is not a card: a loan. */
  loan: boolean;
  /** Today's balance, as the thesis signs it (below zero: you owe). */
  balance: number;
}

/** How often a move between two accounts repeats ("Repeat", board a-move). */
export const MOVE_REPEATS = ['never', 'weekly', 'monthly', 'yearly'] as const;
export type MoveRepeat = (typeof MOVE_REPEATS)[number];

export interface TransferStart {
  fromAccountId?: string;
  toAccountId?: string;
  fromDebtorId?: string;
  toDebtorId?: string;
  amount?: number;
}

const accountKey = (id: string | undefined) => (id ? `a:${id}` : undefined);
const personKey = (id: string | undefined) => (id ? `p:${id}` : undefined);

/**
 * The next day a repeating move makes its own entry after this one: one step
 * after its day, or, for a back-dated move, the first one after `today` (the
 * ones in between are made when it is saved, MOVE-1).
 */
export const nextRepeatOf = (day: string, cadence: Cadence, today: string): string => {
  const recurrence = {cadence, interval: 1, startDate: day, endDate: null};
  return occurrence(recurrence, firstIndexOnOrAfter(recurrence, 1, shiftIsoDay(today, 1)));
};

/**
 * The one Move form (board a-move; the lead's decision 2026-11-22): From and
 * To list every open account on Money and Debts and every person. Account to
 * account is a transfer; account to person a lend through the account;
 * person to account a borrow (or being paid back) through it; person to
 * person is refused. Each is a move: no net worth, Spent or Money in changes
 * (thesis F1). Only a move between two accounts may repeat. An edit is of a
 * transfer and sends only what changed (L6).
 */
export const useTransferForm = (transferId?: string, start: TransferStart = {}) => {
  const {fromAccountId, toAccountId, fromDebtorId, toDebtorId, amount: startAmount} = start;
  const {t} = useTranslation();
  const {showAlert, showDialog} = useDialog();
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  const recurringOn = useProFeature('recurring');
  const [ends, setEnds] = useState<MoveEnd[]>([]);
  const [editing, setEditing] = useState<TransferData | null>(null);
  const [from, setFrom] = useState<string | undefined>(accountKey(fromAccountId) ?? personKey(fromDebtorId));
  const [to, setTo] = useState<string | undefined>(accountKey(toAccountId) ?? personKey(toDebtorId));
  const [amount, setAmount] = useState(startAmount && startAmount > 0 ? String(startAmount) : '');
  const [pickerDate, setPickerDate] = useState(getISODateTime());
  const [note, setNote] = useState('');
  const [repeat, setRepeat] = useState<MoveRepeat>('never');
  const [hasInteracted, setHasInteracted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!userId) {
      return;
    }
    let live = true;
    const today = todayIsoDay();
    Promise.all([
      getNetWorth(userId, today),
      getPersonBalances(userId, today),
      transferId ? getTransferById(transferId) : Promise.resolve(null),
    ])
      .then(([worth, people, transfer]) => {
        if (!live) {
          return;
        }
        const accounts = worth.accounts.filter(account => account.active);
        const next: MoveEnd[] = [
          ...accounts.map(account => ({
            key: `a:${account.accountId}`,
            kind: 'account' as const,
            id: account.accountId,
            name: account.name,
            icon: account.icon,
            color: account.color,
            side: sideOfType(account.type),
            loan: account.type === 'loan',
            balance: account.balance,
          })),
          ...people.map(person => ({
            key: `p:${person.debtorId}`,
            kind: 'person' as const,
            id: person.debtorId,
            name: person.name,
            icon: person.icon,
            color: person.color,
            side: 'owed' as const,
            loan: false,
            balance: person.balance,
          })),
        ];
        setEnds(next);
        setLoaded(true);
        if (transfer) {
          setEditing(transfer);
          setFrom(`a:${transfer.fromAccountId}`);
          setTo(`a:${transfer.toAccountId}`);
          setAmount(String(transfer.amount));
          setPickerDate(`${transfer.date}T09:00:00`);
          setNote(transfer.note);
          return;
        }
        // A new move starts from what it was opened on, else the default account, to another account.
        const given = {
          from: accountKey(fromAccountId) ?? personKey(fromDebtorId),
          to: accountKey(toAccountId) ?? personKey(toDebtorId),
        };
        const others = accounts.filter(account => `a:${account.accountId}` !== given.to);
        const first = given.from ?? accountKey((others.find(a => a.isDefault) ?? others[0])?.accountId);
        setFrom(first);
        setTo(given.to ?? accountKey(accounts.find(a => `a:${a.accountId}` !== first)?.accountId));
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, transferId, fromAccountId, toAccountId, fromDebtorId, toDebtorId]);

  const byKey = useCallback((key: string | undefined) => ends.find(end => end.key === key), [ends]);
  const fromEnd = byKey(from);
  const toEnd = byKey(to);

  // The account picker lists both kinds of end; it reads only id, name, icon and colour.
  const pickable = useMemo(
    (): AccountSummary[] =>
      (editing ? ends.filter(end => end.kind === 'account') : ends).map(end => ({
        id: end.key,
        name: end.name,
        type: end.kind === 'person' ? 'loan' : 'other',
        isDefault: false,
        active: true,
        icon: end.icon,
        color: end.color,
        kind: '',
      })),
    [ends, editing],
  );
  const pickFrom = useCallback(() => {
    void SheetManager.show('account-picker-sheet', {
      payload: {accounts: pickable, selectedId: from, onSelect: setFrom},
    });
  }, [pickable, from]);
  const pickTo = useCallback(() => {
    void SheetManager.show('account-picker-sheet', {payload: {accounts: pickable, selectedId: to, onSelect: setTo}});
  }, [pickable, to]);

  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const schemaIssues = amountSchema.issues(Number(amount));
  const amountErrors = hasInteracted ? schemaIssues.map(issue => issue.message) : [];
  const day = toDayKey(pickerDate);
  const sameEnd = from !== undefined && from === to;
  const twoPeople = fromEnd?.kind === 'person' && toEnd?.kind === 'person';
  const betweenAccounts = fromEnd?.kind === 'account' && toEnd?.kind === 'account';
  const canRepeat = betweenAccounts && !transferId && recurringOn;
  // An edit whose transfer is gone (deleted elsewhere) must not save as a new one.
  const missing = Boolean(transferId) && loaded && editing === null;
  const isValid =
    !missing &&
    (!transferId || editing !== null) &&
    schemaIssues.length === 0 &&
    fromEnd !== undefined &&
    toEnd !== undefined &&
    !sameEnd &&
    !twoPeople &&
    isIsoDay(day) &&
    expenseDescriptionSchema.isValid(note);

  const messageFor = useCallback(
    (error: unknown): string =>
      error instanceof TransferRuleError && error.rule === 'sameAccount'
        ? t('accounts.sameAccount')
        : t('accounts.transferFailed'),
    [t],
  );

  const write = useCallback(
    async (source: MoveEnd, end: MoveEnd, value: number): Promise<void> => {
      const text = note.trim();
      if (!isIsoDay(day)) {
        return;
      }
      if (editing) {
        await updateTransfer(editing.id, {
          ...(source.id === editing.fromAccountId ? {} : {fromAccountId: source.id}),
          ...(end.id === editing.toAccountId ? {} : {toAccountId: end.id}),
          ...(value === editing.amount ? {} : {amount: value}),
          ...(day === editing.date ? {} : {date: day}),
          ...(text === editing.note ? {} : {note: text}),
        });
        return;
      }
      if (source.kind === 'account' && end.kind === 'person') {
        await createDebt(userId, value, text, end.id, pickerDate, LEND, {accountId: source.id});
        return;
      }
      if (source.kind === 'person' && end.kind === 'account') {
        await createDebt(userId, value, text, source.id, pickerDate, BORROW, {accountId: end.id});
        return;
      }
      if (canRepeat && repeat !== 'never') {
        // Through a rule from the move's own day, as Add Spent with Repeat: this move is the rule's
        // first occurrence, and a back-dated one makes every occurrence up to today too (MOVE-1).
        await saveRepeating(
          userId,
          {
            target: 'transfer',
            title: text || t('accounts.repeatMoveTitle', {name: displayAccountName(end.name, t)}),
            categoryId: '',
            accountId: source.id,
            toAccountId: end.id,
            amount: value,
          },
          {cadence: repeat, day, endDate: null},
        );
        return;
      }
      await createTransfer(userId, {
        fromAccountId: source.id,
        toAccountId: end.id,
        amount: value,
        date: day,
        note: text,
      });
    },
    [note, editing, day, userId, pickerDate, canRepeat, repeat, t],
  );

  // State updates land after a render, so a second tap in the same frame would still see `saving` false (M7).
  const savingRef = useRef(false);

  const save = useCallback(async () => {
    if (!isValid || savingRef.current || !fromEnd || !toEnd) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await write(fromEnd, toEnd, Number(amount));
    } catch (error) {
      if (!(error instanceof TransferRuleError)) {
        appendErrorLog(error, false);
      }
      savingRef.current = false;
      setSaving(false);
      await showAlert({type: 'error', message: messageFor(error)});
      return;
    }
    savingRef.current = false;
    setSaving(false);
    goBack();
  }, [isValid, fromEnd, toEnd, write, amount, showAlert, messageFor]);

  const remove = useCallback(async () => {
    if (!editing) {
      return;
    }
    if (!(await showDialog({type: 'warning', message: t('accounts.deleteTransferConfirm')}))) {
      return;
    }
    try {
      await deleteTransfer(editing.id);
    } catch (error) {
      appendErrorLog(error, false);
      await showAlert({type: 'error', message: t('accounts.deleteFailed')});
      return;
    }
    goBack();
  }, [editing, showDialog, showAlert, t]);

  return {
    isEditing: Boolean(transferId),
    missing,
    from: fromEnd,
    to: toEnd,
    pickFrom,
    pickTo,
    /** The amount as a number once it is a valid one; null while it is not. */
    value: schemaIssues.length === 0 ? Number(amount) : null,
    sameEnd,
    twoPeople,
    canRepeat,
    repeat,
    setRepeat,
    day,
    amount,
    setAmount,
    amountErrors,
    onAmountBlur: () => setHasInteracted(true),
    pickerDate,
    setPickerDate,
    note,
    setNote,
    isValid,
    saving,
    save,
    remove,
  };
};
