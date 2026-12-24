import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import type {AccountSummary} from '../../../data/services/accountService';
import {countsInBalance, getNetWorth, getPersonBalances, madeAtOf} from '../../../data/services/netWorthService';
import {
  TransferRuleError,
  createTransfer,
  deleteTransfer,
  getTransferById,
  updateTransfer,
  type TransferData,
} from '../../../data/services/transferService';
import {createDebt, getDebtById, updateDebtById} from '../../../data/services/debtService';
import {createAmountSchema, expenseDescriptionSchema} from '../../../i18n/validationSchema';
import {displayAccountName} from '../../../i18n/displayNames';
import {getISODateTime, isIsoDay, toDayKey, todayIsoDay} from '../../../domain/dates';
import {sideOfType, type AccountSide} from '../../../domain/accounts';
import {BORROW, LEND, isBorrowType} from '../../../domain/debtType';
import {fromMoneyUnits, toMoneyUnits} from '../../../domain/money';
import type {DebtData} from '../../../domain/types';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {useUndo} from '../../../ui/context/UndoContext';
import {deletedWords, moveTitle} from '../../../ui/undoWords';
import {useDebtDelete} from '../../../ui/hooks/useDebtDelete';
import {useFormatAmount} from '../../../ui/hooks/useFormatAmount';
import {useProFeature} from '../../../ui/hooks/useProFeature';
import {saveRepeating} from '../../../ui/hooks/useRepeat';
import {pickerGroupsOf} from '../../../ui/accountPickerGroups';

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
  /**
   * F114 (ruling A1): false when a count holds a move of the form's day (a
   * check or the opening count dated on or after it, or one of that day made
   * after the move), so saving leaves today's balance as it is. Absent: it counts.
   */
  moveCounts?: boolean;
  /** F114: false when a count holds the move being edited, so today's balance never had it. */
  originalCounts?: boolean;
}

/** The move an edit opened with: its two ends (MoveEnd keys) and its amount (F24). */
export interface OriginalMove {
  fromKey: string;
  toKey: string;
  amount: number;
}

/**
 * An end's balance once this move is made ("After this", F24), as the save
 * will leave it. Today's balance already holds the move being edited, so it
 * is taken out first: given back to its From, taken back from its To; unless
 * a count holds it (F114, ruling A1), and then it was never in. A move a count
 * will hold leaves the balance as it is. In money units, so no float drift.
 * `sign` is -1 for From, +1 for To.
 */
export const balanceAfterMove = (
  end: Pick<MoveEnd, 'key' | 'balance' | 'moveCounts' | 'originalCounts'>,
  sign: 1 | -1,
  value: number,
  original: OriginalMove | null,
): number => {
  const was = end.originalCounts === false ? 0 : toMoneyUnits(original?.amount ?? 0);
  const before =
    toMoneyUnits(end.balance) + (end.key === original?.fromKey ? was : 0) - (end.key === original?.toKey ? was : 0);
  return fromMoneyUnits(before + (end.moveCounts === false ? 0 : sign * toMoneyUnits(value)));
};

/** How often a move between two accounts repeats ("Repeat", board a-move). */
export const MOVE_REPEATS = ['never', 'weekly', 'monthly', 'yearly'] as const;
export type MoveRepeat = (typeof MOVE_REPEATS)[number];

export interface TransferStart {
  fromAccountId?: string;
  toAccountId?: string;
  fromDebtorId?: string;
  toDebtorId?: string;
  amount?: number;
  /** D6: a lend or borrow with a person, opened to edit: the person stays one end, an account the other. */
  debtId?: string;
}

const accountKey = (id: string | undefined) => (id ? `a:${id}` : undefined);
const personKey = (id: string | undefined) => (id ? `p:${id}` : undefined);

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
  const {fromAccountId, toAccountId, fromDebtorId, toDebtorId, amount: startAmount, debtId} = start;
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  const recurringOn = useProFeature('recurring');
  const [ends, setEnds] = useState<MoveEnd[]>([]);
  const [editing, setEditing] = useState<TransferData | null>(null);
  // D6: the debt row being edited, and the account end it opened with (a row with none went through the default).
  const [editingDebt, setEditingDebt] = useState<{debt: DebtData; accountKey: string} | null>(null);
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
      debtId ? getDebtById(debtId) : Promise.resolve(null),
    ])
      .then(([worth, people, transfer, debt]) => {
        if (!live) {
          return;
        }
        // The open accounts: what a new move starts from and may choose.
        const accounts = worth.accounts.filter(account => account.active);
        // B109: an edit also keeps its own ends, closed or not, so the form opens whole and a typo
        // in an old move can be fixed without choosing another account. B166: and so with people:
        // one switched off (only an old backup can) is offered to their own debt alone, as Debts lists none.
        const ownAccounts = new Set([transfer?.fromAccountId, transfer?.toAccountId, debt?.accountId]);
        const next: MoveEnd[] = [
          ...worth.accounts
            .filter(account => account.active || ownAccounts.has(account.accountId))
            .map(account => ({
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
          ...people
            .filter(person => person.active || person.debtorId === debt?.debtorId)
            .map(person => ({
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
        if (debt) {
          // A lend went from an account to the person; a borrow (or being paid back) the other way.
          const through = accountKey(debt.accountId ?? accounts.find(a => a.isDefault)?.accountId) ?? '';
          const person = `p:${debt.debtorId}`;
          const lend = !isBorrowType(debt.type);
          setEditingDebt({debt, accountKey: through});
          setFrom(lend ? through : person);
          setTo(lend ? person : through);
          setAmount(String(debt.amount));
          setPickerDate(debt.date);
          setNote(debt.description);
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
  }, [userId, transferId, debtId, fromAccountId, toAccountId, fromDebtorId, toDebtorId]);

  const byKey = useCallback((key: string | undefined) => ends.find(end => end.key === key), [ends]);
  const fromEnd = byKey(from);
  const toEnd = byKey(to);

  // The account picker lists both kinds of end; it reads only id, name, icon and colour.
  const pickable = useMemo(
    (): AccountSummary[] =>
      // An edit keeps its kind: a transfer's ends are accounts; a debt's are accounts and its own person.
      (editing
        ? ends.filter(end => end.kind === 'account')
        : editingDebt
          ? ends.filter(end => end.kind === 'account' || end.id === editingDebt.debt.debtorId)
          : ends
      ).map(end => ({
        id: end.key,
        name: end.name,
        type: end.kind === 'person' ? 'loan' : 'other',
        isDefault: false,
        active: true,
        icon: end.icon,
        color: end.color,
        kind: '',
      })),
    [ends, editing, editingDebt],
  );
  // CU3: an end has no heading of its own, so the picker groups by Held, Owed, then People, each with today's balance.
  const pickerExtras = useMemo(() => {
    const listed = new Set(pickable.map(end => end.id));
    const shown = ends.filter(end => listed.has(end.key));
    const headingOf = (end: MoveEnd) =>
      end.kind === 'person'
        ? t('debts.tabPerson')
        : end.side === 'held'
          ? t('accounts.sideHeld')
          : t('accounts.sideOwed');
    return {
      groups: pickerGroupsOf(
        shown.map(end => ({id: end.key, side: end.kind === 'person' ? 'owed' : end.side, heading: headingOf(end)})),
      ),
      balances: new Map(shown.map(end => [end.key, end.balance])),
    };
  }, [ends, pickable, t]);
  const pickFrom = useCallback(() => {
    void SheetManager.show('account-picker-sheet', {
      payload: {accounts: pickable, selectedId: from, onSelect: setFrom, ...pickerExtras},
    });
  }, [pickable, from, pickerExtras]);
  const pickTo = useCallback(() => {
    void SheetManager.show('account-picker-sheet', {
      payload: {accounts: pickable, selectedId: to, onSelect: setTo, ...pickerExtras},
    });
  }, [pickable, to, pickerExtras]);

  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const schemaIssues = amountSchema.issues(Number(amount));
  const amountErrors = hasInteracted ? schemaIssues.map(issue => issue.message) : [];
  const day = toDayKey(pickerDate);
  const sameEnd = from !== undefined && from === to;
  const twoPeople = fromEnd?.kind === 'person' && toEnd?.kind === 'person';
  const betweenAccounts = fromEnd?.kind === 'account' && toEnd?.kind === 'account';
  const canRepeat = betweenAccounts && !transferId && !debtId && recurringOn;
  // An edit whose transfer or debt is gone (deleted elsewhere) must not save as a new one.
  const missing = loaded && ((Boolean(transferId) && editing === null) || (Boolean(debtId) && editingDebt === null));
  // A debt stays a debt with its own person: one end that person, the other an account (two accounts: no person).
  const debtEndsKept =
    editingDebt === null ||
    (fromEnd?.kind === 'person' ? fromEnd.id : toEnd?.kind === 'person' ? toEnd.id : null) ===
      editingDebt.debt.debtorId;
  // F5: an end not chosen yet (one account only) is named when Move is pressed, not a grey button.
  const missingEnd: 'from' | 'to' | null = !loaded
    ? null
    : fromEnd === undefined
      ? 'from'
      : toEnd === undefined
        ? 'to'
        : null;
  // F24: what the edited move was, so "After this" takes it out of today's balances first.
  const original = useMemo((): OriginalMove | null => {
    if (editing) {
      return {fromKey: `a:${editing.fromAccountId}`, toKey: `a:${editing.toAccountId}`, amount: editing.amount};
    }
    if (editingDebt) {
      const {debt, accountKey: through} = editingDebt;
      const person = `p:${debt.debtorId}`;
      const lend = !isBorrowType(debt.type);
      return {fromKey: lend ? through : person, toKey: lend ? person : through, amount: debt.amount};
    }
    return null;
  }, [editing, editingDebt]);
  // F114 (ruling A1): whether a count holds the move (and the one being edited) on each account end,
  // with the inputs it was read for: an answer for another day or other ends is never used.
  const [held, setHeld] = useState<{
    readFor: string;
    ends: Record<string, Pick<MoveEnd, 'moveCounts' | 'originalCounts'>>;
  } | null>(null);
  const originalRow = useMemo(
    () =>
      editing
        ? {table: 'transfers' as const, id: editing.id, date: editing.date}
        : editingDebt
          ? {table: 'debts' as const, id: editingDebt.debt.id, date: editingDebt.debt.date}
          : null,
    [editing, editingDebt],
  );
  const fromKey = fromEnd?.kind === 'account' ? fromEnd.key : undefined;
  const toKey = toEnd?.kind === 'account' ? toEnd.key : undefined;
  const heldInputs = JSON.stringify([userId, day, fromKey ?? null, toKey ?? null, originalRow?.id ?? null]);
  useEffect(() => {
    if (!userId || !isIsoDay(day)) {
      return;
    }
    let live = true;
    const today = todayIsoDay();
    const accountKeys = [fromKey, toKey].filter((key): key is string => key !== undefined);
    (async () => {
      // An edit keeps when the row was made; a new move is made now.
      const madeAt = originalRow ? await madeAtOf(originalRow.table, originalRow.id) : null;
      const made = madeAt ?? Date.now();
      const next: Record<string, Pick<MoveEnd, 'moveCounts' | 'originalCounts'>> = {};
      for (const key of accountKeys) {
        const id = key.slice(2);
        next[key] = {
          moveCounts: await countsInBalance(userId, id, {date: day, createdAt: made}, today),
          originalCounts: originalRow
            ? await countsInBalance(userId, id, {date: originalRow.date, createdAt: made}, today)
            : true,
        };
      }
      if (live) {
        setHeld({readFor: heldInputs, ends: next});
      }
      // Not read: "After this" stays hidden (afterKnown) rather than assuming the move counts.
    })().catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, day, fromKey, toKey, originalRow, heldInputs]);
  const heldNow = held?.readFor === heldInputs ? held.ends : null;
  const withHeld = (end: MoveEnd | undefined): MoveEnd | undefined =>
    end && heldNow?.[end.key] ? {...end, ...heldNow[end.key]} : end;
  const isValid =
    !missing &&
    (!transferId || editing !== null) &&
    (!debtId || editingDebt !== null) &&
    debtEndsKept &&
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
      if (editingDebt) {
        // Only what changed (L6): the type follows which end is the person, the account the other end.
        const {debt} = editingDebt;
        const lend = source.kind === 'account';
        const through = lend ? source : end;
        const type = lend ? LEND : BORROW;
        await updateDebtById(
          debt.id,
          value === debt.amount ? undefined : value,
          text === debt.description ? undefined : text,
          pickerDate === debt.date ? undefined : pickerDate,
          type === (isBorrowType(debt.type) ? BORROW : LEND) ? undefined : type,
          through.key === editingDebt.accountKey ? undefined : through.id,
        );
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
            // P5-L4 (D-J): into a card or a loan the rule pays its bill. A stored title: older rules keep theirs.
            title:
              text ||
              t(end.side === 'owed' ? 'accounts.repeatPayBillTitle' : 'accounts.repeatMoveTitle', {
                name: displayAccountName(end.name, t),
              }),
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
    [note, editing, editingDebt, day, userId, pickerDate, canRepeat, repeat, t],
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
    leaveSaved();
  }, [isValid, fromEnd, toEnd, write, amount, showAlert, messageFor]);

  // R5, owner ruling D-N: one move is a single entry, so no confirm; the delete waits behind the
  // app's undo strip, which names it and shows on the screen this one goes back to.
  const {offer} = useUndo();
  const formatAmount = useFormatAmount();
  const deleteDebt = useDebtDelete();
  const remove = useCallback(async () => {
    if (editingDebt) {
      // A debt has no undo window: it asks first (D6), naming a let-go pair when it has one (D-M).
      const {debt} = editingDebt;
      if (await deleteDebt({id: debt.id, amount: debt.amount, settlement: false})) {
        leaveSaved();
      }
      return;
    }
    if (!editing) {
      return;
    }
    const id = editing.id;
    // C12: named as its row shows it, by the ends it was saved with (the form may have changed them).
    const endName = (accountId: string) => displayAccountName(byKey(`a:${accountId}`)?.name ?? '', t);
    const title = moveTitle(t, editing.note, endName(editing.fromAccountId), endName(editing.toAccountId));
    offer({
      ...deletedWords(t, title, formatAmount(editing.amount)),
      hides: id,
      commit: () => deleteTransfer(id),
      onFailed: async error => {
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('accounts.deleteFailed')});
      },
      leaving: true,
    });
    leaveSaved();
  }, [editing, editingDebt, deleteDebt, offer, formatAmount, showAlert, t, byKey]);

  return {
    isEditing: Boolean(transferId) || Boolean(debtId),
    /** The accounts, people and any edited move are read: the form holds its opening values (F143). */
    loaded,
    missing,
    from: withHeld(fromEnd),
    to: withHeld(toEnd),
    /** Whether a count holds the move is read for the form as it stands: "After this" can be shown. */
    afterKnown: heldNow !== null,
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
    missingEnd,
    original,
    saving,
    save,
    remove,
  };
};
