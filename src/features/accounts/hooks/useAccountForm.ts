import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import type {ParseKeys} from 'i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {
  AccountRuleError,
  createAccount,
  getAccountById,
  getAccounts,
  setAccountArchived,
  setDefaultAccount,
  updateAccount,
  type AccountFields,
  type AccountRecord,
  type AccountSummary,
} from '../../../data/services/accountService';
import {createPerson, DebtorNameTakenError, getAllDebtorsByUserId} from '../../../data/services/debtorService';
import {
  ACCOUNT_NAME_MAX,
  accountKindKey,
  canBeDefault,
  cleanAccountKind,
  isValidAccountKind,
  isValidAccountName,
  marksOfType,
  sideOfType,
  storedTypeOfMarks,
  type AccountSide,
} from '../../../domain/accounts';
import {isIsoDay, todayIsoDay} from '../../../domain/dates';
import {fromMoneyUnits, toMoneyUnits} from '../../../domain/money';
import {normalizeAmountInput, normalizeSignedAmountInput} from '../../../domain/amountInput';
import {goBack} from '../../../platform/navigationUtils';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {headingOf} from '../../../ui/accountWords';
import {displayAccountName, displayDebtAccountName} from '../../../i18n/displayNames';
import {nameSchema} from '../../../i18n/validationSchema';
import {ACCOUNT_TYPE_ICON, parseSignedAmount} from '../accountCopy';

/** On an owed account, which way the balance it already has runs (board a-add-owed). */
export type OwedWay = 'iOwe' | 'owedToMe';

/** A new person's tile, as the free app draws a person (useDebtorForm). */
const PERSON_ICON = 'user';
const PERSON_COLOR = '#3A85B5';

/** The headings offered when the owner has none of their own on a side yet. */
const PRESET_HEADINGS: Record<AccountSide, readonly ParseKeys[]> = {
  held: ['accounts.typeBank', 'accounts.typeCash', 'accounts.kindFunds'],
  owed: ['accounts.headCards', 'accounts.headLoans'],
};

/**
 * The one Add account form for Money and Debts (boards a-add-account,
 * a-add-owed; build brief 2026-11-22). Name; Held or Owed; the heading it is
 * listed under; a balance it already has, as of a day (zero works the
 * Opening out at the start, thesis Rule 3); whether a market price sets its
 * worth (Held only, fixed once made, thesis P7); whether it pays. The four
 * answers map to the stored types (domain/accounts.storedTypeOfMarks), so no
 * schema changes. An edit sends only what changed (L6).
 *
 * On Owed, "A person" makes a person in place of an account (audit
 * 2026-11-29, owner answer 1): a `debtors` row under the heading, the free
 * Add debtor's rules for the name, and nothing else, as 2.8's Add person
 * (debtorService.createPerson): what stands between you is recorded as lends
 * and borrows on the person's screen. A person is edited on the person form.
 */
export const useAccountForm = (accountId?: string, startSide: AccountSide = 'held') => {
  const {t} = useTranslation();
  const {showAlert, showDialog} = useDialog();
  const userId = useAppSelector(selectUserId);
  const [loaded, setLoaded] = useState<AccountRecord | null>(null);
  const [accounts, setAccounts] = useState<AccountSummary[]>([]);
  const [debtors, setDebtors] = useState<ReadonlyArray<{title: string; type: string; active: boolean}>>([]);
  const [name, setName] = useState('');
  const [side, setSideState] = useState<AccountSide>(startSide);
  const [heading, setHeading] = useState('');
  const [shownHeading, setShownHeading] = useState('');
  const [hasBalance, setHasBalance] = useState(false);
  const [owedWay, setOwedWay] = useState<OwedWay>('iOwe');
  const [balance, setBalanceText] = useState('');
  const [asOf, setAsOfDay] = useState<string>(todayIsoDay());
  const [asOfTouched, setAsOfTouched] = useState(false);
  const [priced, setPricedState] = useState(false);
  const [paysWith, setPaysWithState] = useState(true);
  const [person, setPersonState] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) {
      return;
    }
    let live = true;
    Promise.all([getAccounts(userId), getAllDebtorsByUserId(userId)])
      .then(([found, people]) => {
        if (live) {
          setAccounts(found);
          setDebtors(people.map(debtor => ({title: debtor.title, type: debtor.type, active: debtor.debtorStatus})));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!accountId) {
      return;
    }
    let live = true;
    getAccountById(accountId)
      .then(found => {
        if (!live || !found) {
          return;
        }
        const marks = marksOfType(found.type);
        const label = headingOf(found, t);
        setLoaded(found);
        setName(found.name);
        setSideState(marks.side);
        setPricedState(marks.priced);
        setPaysWithState(marks.paysWith);
        setHeading(label);
        setShownHeading(label);
        setHasBalance(found.openingBalance !== 0 || found.openingDate !== null);
        setOwedWay(found.openingBalance > 0 ? 'owedToMe' : 'iOwe');
        // What is owed is typed as the statement prints it; the way it runs is the switch above it.
        setBalanceText(
          found.openingBalance === 0
            ? ''
            : String(marks.side === 'owed' ? Math.abs(found.openingBalance) : found.openingBalance),
        );
        setAsOfDay(found.openingDate ?? todayIsoDay());
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [accountId, t]);

  // The default account takes every entry that names none: it stays held and paid with.
  const isDefault = loaded?.isDefault ?? false;
  // Priced is fixed once made (thesis P7): an edit shows it and cannot change it.
  const pricedLocked = Boolean(accountId);
  // No stored type is owed and priced: a priced account stays held.
  const sideLocked = isDefault || (Boolean(accountId) && priced);

  const setSide = useCallback(
    (next: AccountSide) => {
      if (sideLocked || next === side) {
        return;
      }
      // Held or owed is a mark and never changes a balance (thesis Rule 3, Result 3). Each side
      // writes the balance its own way (owed: unsigned plus which way it runs; held: signed), so the
      // text is rewritten for the new side to the same signed amount.
      const typedNow = balance.trim() === '' ? 0 : parseSignedAmount(balance);
      if (Number.isFinite(typedNow) && typedNow !== 0) {
        const signedNow = side === 'owed' && owedWay === 'iOwe' ? -typedNow : typedNow;
        if (next === 'owed') {
          setOwedWay(signedNow > 0 ? 'owedToMe' : 'iOwe');
          setBalanceText(String(Math.abs(signedNow)));
        } else {
          setBalanceText(String(signedNow));
        }
      }
      setSideState(next);
      setHeading('');
      if (next === 'owed') {
        setPricedState(false);
      } else {
        setPersonState(false);
      }
    },
    [sideLocked, side, balance, owedWay],
  );
  // Only a new entry on Owed can be a person; an account is never turned into one.
  const personOffered = !accountId && side === 'owed';
  const setPerson = useCallback(
    (next: boolean) => {
      if (personOffered && next !== person) {
        setPersonState(next);
        setHeading('');
        // A person is only a name and a heading, as 2.8's Add person: what stands between you is
        // recorded as lends and borrows on their screen, dated when it happened (owner, 2026-11-29).
        setHasBalance(false);
      }
    },
    [personOffered, person],
  );
  const setPriced = useCallback(
    (next: boolean) => {
      if (pricedLocked || side === 'owed') {
        return;
      }
      setPricedState(next);
      // A priced account is never paid with (domain/accounts.canPayFrom).
      if (next) {
        setPaysWithState(false);
      }
    },
    [pricedLocked, side],
  );
  // The default stays paid with, a priced account is never paid with (domain/accounts.canBeDefault, canPayFrom).
  const setPaysWith = useCallback(
    (next: boolean) => {
      if (!(priced || isDefault)) {
        setPaysWithState(next);
      }
    },
    [priced, isDefault],
  );
  const setBalance = useCallback(
    (text: string) => setBalanceText(side === 'owed' ? normalizeAmountInput(text) : normalizeSignedAmountInput(text)),
    [side],
  );
  const setAsOf = useCallback((day: string) => {
    setAsOfDay(day);
    setAsOfTouched(true);
  }, []);

  /** A person's headings in use, by key, with the word each is stored as (an old 'Person' stays 'Person'). */
  const personHeadings = useMemo(() => {
    const byKey = new Map<string, {label: string; stored: string}>();
    for (const debtor of debtors) {
      const label = cleanAccountKind(displayDebtAccountName(debtor.type, t));
      if (label && !byKey.has(accountKindKey(label))) {
        byKey.set(accountKindKey(label), {label, stored: debtor.type});
      }
    }
    return byKey;
  }, [debtors, t]);

  /** The headings of this side in use, first seen first, then the presets not in use (List under). */
  const headings = useMemo(() => {
    const seen = new Map<string, string>();
    const add = (label: string) => {
      const clean = cleanAccountKind(label);
      if (clean && !seen.has(accountKindKey(clean))) {
        seen.set(accountKindKey(clean), clean);
      }
    };
    if (person) {
      // As the free Add debtor offers them: the people's headings in use, then Friends and Family.
      personHeadings.forEach(({label}) => add(label));
      [t('debtsTab.headFriends'), t('debtsTab.headFamily')].forEach(add);
      return [...seen.entries()].map(([key, label]) => ({key, label}));
    }
    accounts
      .filter(account => account.active && sideOfType(account.type) === side)
      .forEach(account => add(headingOf(account, t)));
    if (side === 'owed') {
      personHeadings.forEach(({label}) => add(label));
    }
    PRESET_HEADINGS[side].forEach(key => add(t(key)));
    return [...seen.entries()].map(([key, label]) => ({key, label}));
  }, [accounts, personHeadings, person, side, t]);

  // Backups name a person by title: two active of one name would merge on restore (useDebtorForm, B2).
  // And one person is never both a debtor and an owed account: the Move picker would list them twice.
  const nameKey = name.trim().toLowerCase();
  const isPersonName =
    nameKey.length > 0 && debtors.some(debtor => debtor.active && debtor.title.trim().toLowerCase() === nameKey);
  const isAccountName =
    nameKey.length > 0 &&
    accounts.some(account => account.id !== accountId && account.name.trim().toLowerCase() === nameKey);
  const isDuplicate = person ? isPersonName || isAccountName : side === 'owed' && isPersonName;

  const typed = balance.trim() === '' ? 0 : parseSignedAmount(balance);
  const signed = side === 'owed' && owedWay === 'iOwe' ? -typed : typed;
  const openingBalance = hasBalance ? fromMoneyUnits(toMoneyUnits(signed)) : 0;
  const isValid = person
    ? nameSchema.isValid(name.trim()) && !isDuplicate && isValidAccountKind(heading)
    : isValidAccountName(name) &&
      !isDuplicate &&
      name.trim().length <= ACCOUNT_NAME_MAX &&
      isValidAccountKind(heading) &&
      (!hasBalance || (Number.isFinite(typed) && isIsoDay(asOf)));

  // The day the balance is saved as of: a balance that loaded "from the start" (no day) keeps no
  // day until the owner picks one; any other, the day the form shows, picked or not (audit H2).
  // One value for what is shown ("From the start") and what is saved.
  const hadBalance = loaded !== null && (loaded.openingBalance !== 0 || loaded.openingDate !== null);
  const savedDay =
    !hasBalance || (loaded !== null && hadBalance && loaded.openingDate === null && !asOfTouched) ? null : asOf;

  const messageFor = useCallback(
    (error: unknown): string => {
      if (error instanceof AccountRuleError) {
        if (error.rule === 'nameTaken') {
          return t('accounts.nameTaken');
        }
        if (error.rule === 'notADefaultType') {
          return t('accounts.notADefaultType');
        }
        if (error.rule === 'nameNotValid') {
          return t('accounts.nameNotValid');
        }
      }
      if (error instanceof DebtorNameTakenError) {
        return t('validation.duplicateDebtor');
      }
      return t('accounts.saveFailed');
    },
    [t],
  );

  // M7 (audit 2026-11-29): `saving` is render state, so two taps in one frame both read it as
  // false (two Ravis, or two accounts). The ref holds at once; released only on a failure.
  const savingRef = useRef(false);
  const save = useCallback(async () => {
    if (!isValid || savingRef.current) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      if (person) {
        const word = cleanAccountKind(heading);
        // A heading in use keeps the word it is stored as; a new one is stored as typed.
        const stored = personHeadings.get(accountKindKey(word))?.stored ?? word;
        await createPerson(userId, {title: name, type: stored, icon: PERSON_ICON, color: PERSON_COLOR});
        setSaving(false);
        goBack();
        return;
      }
      const type = storedTypeOfMarks({side, priced, paysWith}, heading);
      // The word a stored type is listed under by itself is not stored again as the owner's own.
      const ownKind =
        accountKindKey(heading) === accountKindKey(headingOf({type, kind: ''}, t)) ? '' : cleanAccountKind(heading);
      if (accountId && loaded) {
        const before = marksOfType(loaded.type);
        const marksChanged = before.side !== side || before.paysWith !== paysWith;
        const headingChanged = accountKindKey(heading) !== accountKindKey(shownHeading);
        const patch: Partial<AccountFields> = {};
        if (name.trim() !== loaded.name) patch.name = name;
        // An unknown or old stored type is kept until the owner changes what the account is.
        if ((marksChanged || headingChanged) && type !== loaded.type) patch.type = type;
        if (marksChanged || headingChanged) patch.kind = ownKind;
        if (openingBalance !== loaded.openingBalance) patch.openingBalance = openingBalance;
        if (savedDay !== loaded.openingDate) patch.openingDate = savedDay;
        await updateAccount(accountId, patch);
      } else {
        await createAccount(userId, {
          name,
          type,
          openingBalance,
          openingDate: savedDay,
          icon: ACCOUNT_TYPE_ICON[type],
          color: '',
          kind: ownKind,
        });
      }
    } catch (error) {
      if (!(error instanceof AccountRuleError || error instanceof DebtorNameTakenError)) {
        appendErrorLog(error, false);
      }
      savingRef.current = false;
      setSaving(false);
      await showAlert({type: 'error', message: messageFor(error)});
      return;
    }
    setSaving(false);
    goBack();
  }, [
    isValid,
    person,
    personHeadings,
    savedDay,
    side,
    priced,
    paysWith,
    heading,
    shownHeading,
    openingBalance,
    accountId,
    loaded,
    name,
    userId,
    showAlert,
    messageFor,
    t,
  ]);

  // Only a held account paid with can take the entries that name none (domain/accounts.canBeDefault).
  const canMakeDefault = loaded !== null && loaded.active && !loaded.isDefault && canBeDefault(loaded.type);

  /** Not drawn on the boards; kept from the old account screen so an account can still be made default or closed. */
  const makeDefault = useCallback(async () => {
    if (!loaded || !canMakeDefault) {
      return;
    }
    try {
      await setDefaultAccount(loaded.id);
      await showAlert({type: 'success', message: t('accounts.defaultSet', {name: displayAccountName(loaded.name, t)})});
      setLoaded({...loaded, isDefault: true});
    } catch (error) {
      appendErrorLog(error, false);
      await showAlert({type: 'error', message: t('accounts.saveFailed')});
    }
  }, [loaded, canMakeDefault, showAlert, t]);

  const toggleClosed = useCallback(async () => {
    if (!loaded) {
      return;
    }
    if (loaded.active) {
      if (loaded.isDefault) {
        await showAlert({type: 'info', message: t('accounts.defaultCannotBeArchived')});
        return;
      }
      if (
        !(await showDialog({
          type: 'warning',
          message: t('accounts.closeAsk', {name: displayAccountName(loaded.name, t)}),
        }))
      ) {
        return;
      }
    }
    try {
      await setAccountArchived(loaded.id, loaded.active);
      setLoaded({...loaded, active: !loaded.active});
    } catch (error) {
      appendErrorLog(error, false);
      await showAlert({type: 'error', message: t('accounts.saveFailed')});
    }
  }, [loaded, showAlert, showDialog, t]);

  return {
    isEditing: Boolean(accountId),
    ready: !accountId || loaded !== null,
    loaded,
    name,
    setName,
    side,
    setSide,
    sideLocked,
    headings,
    heading,
    setHeading,
    hasBalance,
    setHasBalance,
    owedWay,
    setOwedWay,
    balance,
    setBalance,
    asOf,
    setAsOf,
    priced,
    setPriced,
    pricedLocked,
    paysWith,
    setPaysWith,
    /** Owed, new only: whether this is a person (a `debtors` row) rather than a card or a loan. */
    personOffered,
    person,
    setPerson,
    /** A person: an active person already has this name (the free Add debtor's rule). */
    isDuplicate,
    /** The balance is saved with no day: "From the start" is shown in place of a date. */
    fromStart: hasBalance && savedDay === null,
    /** The default account's name: a person's balance already there goes through it. */
    /** Paying is fixed off on a priced account and on for the default one. */
    paysLocked: priced || isDefault,
    isValid,
    saving,
    save,
    canMakeDefault,
    makeDefault,
    toggleClosed,
  };
};
