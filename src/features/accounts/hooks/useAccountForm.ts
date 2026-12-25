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
import {createRule} from '../../../data/services/recurringService';
import {rerunProducers} from '../../../pro/producers';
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
import {isIsoDay, shiftIsoDay, todayIsoDay} from '../../../domain/dates';
import type {IsoDay} from '../../../domain/types';
import {fromMoneyUnits, toMoneyUnits} from '../../../domain/money';
import {normalizeAmountInput, normalizeSignedAmountInput} from '../../../domain/amountInput';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';
import {headingOf} from '../../../ui/accountWords';
import {displayAccountName, displayDebtAccountName} from '../../../i18n/displayNames';
import {createAmountSchema, nameSchema} from '../../../i18n/validationSchema';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {ACCOUNT_TYPE_ICON, parseSignedAmount} from '../accountCopy';
import {DEFAULT_PERSON_COLOR, PERSON_ICON} from '../../../domain/people';

/** On an owed account, which way the balance it already has runs (board a-add-owed). */
export type OwedWay = 'iOwe' | 'owedToMe';

/** How often a new loan's or card's repayment repeats (ruling D-O W3), and the rule each makes. */
export type RepayEvery = 'week' | 'twoWeeks' | 'month';
const REPAY_RULE: Record<RepayEvery, {cadence: 'weekly' | 'monthly'; interval: number; days: number}> = {
  week: {cadence: 'weekly', interval: 1, days: 7},
  twoWeeks: {cadence: 'weekly', interval: 2, days: 14},
  month: {cadence: 'monthly', interval: 1, days: 30},
};

/**
 * A11: the marks a preset heading means, set when the owner picks it (they can
 * still flip the switches after). Without them, a "Loans" account saved with
 * the defaults was stored as a card, and "Funds" as money to spend.
 */
const PRESET_MARKS: ReadonlyArray<{key: ParseKeys; paysWith: boolean; priced?: true}> = [
  {key: 'accounts.headCards', paysWith: true},
  {key: 'accounts.headLoans', paysWith: false},
  {key: 'accounts.kindFunds', paysWith: false, priced: true},
  {key: 'accounts.typeBank', paysWith: true},
  {key: 'accounts.typeCash', paysWith: true},
  {key: 'accounts.typeWallet', paysWith: true},
];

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
  const [repayAmount, setRepayAmountText] = useState('');
  const [repayEvery, setRepayEvery] = useState<RepayEvery>('month');
  const [repayPicked, setRepayPicked] = useState<IsoDay | null>(null);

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
        // B158: the price switch turned "I pay with this" off; with the price gone it is on again,
        // as on an untouched form (or a bank account came back from Owed as one never paid with).
        if (priced) {
          setPaysWithState(true);
        }
        setPricedState(false);
      } else {
        setPersonState(false);
      }
    },
    [sideLocked, side, balance, owedWay, priced],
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
  /** The owner picks a heading: a preset sets the marks it means (A11); an own word sets none. */
  const pickHeading = useCallback(
    (next: string) => {
      setHeading(next);
      if (person) {
        return;
      }
      const marks = PRESET_MARKS.find(preset => accountKindKey(t(preset.key)) === accountKindKey(next));
      if (!marks) {
        return;
      }
      // Priced is fixed once made (thesis P7), and only a new held account can be priced.
      const pricedNext = !accountId && side === 'held' ? marks.priced === true : priced;
      if (!accountId && side === 'held') {
        setPricedState(pricedNext);
      }
      // The default stays paid with; a priced account is never paid with (domain/accounts.canPayFrom).
      if (!isDefault) {
        setPaysWithState(pricedNext ? false : marks.paysWith);
      }
    },
    [person, t, accountId, side, priced, isDefault],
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
    // A13: an account is offered its side's headings in use and the presets. A people's heading comes
    // only once an owed account is under it (a heading holding both); the default "Person" never does.
    accounts
      .filter(account => account.active && sideOfType(account.type) === side)
      .forEach(account => add(headingOf(account, t)));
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

  // A12, ruling D-O W3: a new loan or card (not a person) may set its repayment, which repeats as a
  // move from the default account under Coming up. Never an "EMI" (ruling D-K).
  const repayOffered = !accountId && side === 'owed' && !person;
  const setRepayAmount = useCallback((text: string) => setRepayAmountText(normalizeAmountInput(text)), []);
  const setRepayNext = useCallback((day: string) => {
    if (isIsoDay(day)) {
      setRepayPicked(day);
    }
  }, []);
  const repayValue = repayAmount.trim() === '' ? null : Number(repayAmount);
  const repaySet = repayOffered && repayValue !== null;
  const repayNext: IsoDay = repayPicked ?? shiftIsoDay(todayIsoDay(), REPAY_RULE[repayEvery].days);
  // B21: a repayment that turns Add off says why, under its field ("Amount must be at least 0.01.").
  // B162: so do more decimals than the currency has and an amount over the limit, as on the move form.
  const currencyCode = useAppSelector(selectCurrencyCode);
  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const repayValid = !repaySet || (repayValue !== null && amountSchema.isValid(repayValue));
  const repayError = repayValid ? undefined : amountSchema.issues(repayValue ?? Number.NaN)[0]?.message;

  const typed = balance.trim() === '' ? 0 : parseSignedAmount(balance);
  // B162: a balance may be nothing or below zero, so its size is what is checked, and never "at least".
  const balanceError =
    hasBalance && Number.isFinite(typed) && typed !== 0 ? amountSchema.issues(Math.abs(typed))[0]?.message : undefined;
  const signed = side === 'owed' && owedWay === 'iOwe' ? -typed : typed;
  const openingBalance = hasBalance ? fromMoneyUnits(toMoneyUnits(signed)) : 0;
  const isValid = person
    ? nameSchema.isValid(name.trim()) && !isDuplicate && isValidAccountKind(heading)
    : isValidAccountName(name) &&
      !isDuplicate &&
      name.trim().length <= ACCOUNT_NAME_MAX &&
      isValidAccountKind(heading) &&
      (!hasBalance || (Number.isFinite(typed) && isIsoDay(asOf))) &&
      balanceError === undefined &&
      repayValid;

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

  // B143: what is reminded follows the accounts (a bill paid from a closed account "Needs an
  // account"), so the producers run again when one is closed or reopened. A reminder that cannot
  // be set is logged and never said as a failed save: the account was saved.
  const setRemindersAgain = useCallback(async () => {
    try {
      await rerunProducers();
    } catch (error) {
      appendErrorLog(error, false);
    }
  }, []);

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
        await createPerson(userId, {title: name, type: stored, icon: PERSON_ICON, color: DEFAULT_PERSON_COLOR});
        setSaving(false);
        leaveSaved();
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
        const newId = await createAccount(userId, {
          name,
          type,
          openingBalance,
          openingDate: savedDay,
          icon: ACCOUNT_TYPE_ICON[type],
          color: '',
          kind: ownKind,
        });
        if (repaySet && repayValue !== null) {
          // A second write: if it fails the account stays, so the form closes and says so (no second account).
          try {
            const from = accounts.find(account => account.isDefault && account.active);
            if (!from) {
              throw new Error('No default account to repay from');
            }
            const rule = REPAY_RULE[repayEvery];
            await createRule(
              userId,
              {
                target: 'transfer',
                title: t('accounts.repayTitle', {name: name.trim()}),
                categoryId: '',
                accountId: from.id,
                toAccountId: newId,
                amount: repayValue,
                cadence: rule.cadence,
                interval: rule.interval,
                startDate: repayNext,
                endDate: null,
                remindDaysBefore: null,
              },
              todayIsoDay(),
            );
            await rerunProducers();
          } catch (error) {
            appendErrorLog(error, false);
            setSaving(false);
            await showAlert({type: 'error', message: t('accounts.repayNotSet', {name: name.trim()})});
            leaveSaved();
            return;
          }
        }
      }
    } catch (error) {
      if (!(error instanceof AccountRuleError || error instanceof DebtorNameTakenError)) {
        appendErrorLog(error, false);
      }
      // B155: a closed account that holds nothing is on no list, so its name could never be used
      // again and it could never be reopened. A new account under that name offers to reopen it.
      const closed =
        !accountId && error instanceof AccountRuleError && error.rule === 'nameTaken'
          ? accounts.find(account => !account.active && account.name.trim().toLowerCase() === nameKey)
          : undefined;
      if (closed) {
        const reopen = await showDialog({
          type: 'info',
          message: t('accounts.nameTakenClosed', {name: displayAccountName(closed.name, t)}),
          okLabel: t('accounts.reopenAccount'),
        });
        if (reopen) {
          try {
            await setAccountArchived(closed.id, false);
          } catch (reopenError) {
            appendErrorLog(reopenError, false);
            savingRef.current = false;
            setSaving(false);
            await showAlert({type: 'error', message: t('accounts.saveFailed')});
            return;
          }
          await setRemindersAgain();
          setSaving(false);
          leaveSaved();
          return;
        }
        savingRef.current = false;
        setSaving(false);
        return;
      }
      savingRef.current = false;
      setSaving(false);
      await showAlert({type: 'error', message: messageFor(error)});
      return;
    }
    setSaving(false);
    leaveSaved();
  }, [
    nameKey,
    showDialog,
    setRemindersAgain,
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
    accounts,
    repaySet,
    repayValue,
    repayEvery,
    repayNext,
  ]);

  // Only a held account paid with can take the entries that name none (domain/accounts.canBeDefault).
  // B157: and only while the form shows it so. Once it is the default its side and "I pay with this"
  // lock, so a change left on them could not be taken back and Update was refused.
  const canMakeDefault =
    loaded !== null &&
    loaded.active &&
    !loaded.isDefault &&
    canBeDefault(loaded.type) &&
    side === 'held' &&
    paysWith &&
    !priced;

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
          tone: 'danger',
          message: t('accounts.closeAsk', {name: displayAccountName(loaded.name, t)}),
          okLabel: t('accounts.closeOk'),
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
      return;
    }
    await setRemindersAgain();
  }, [loaded, showAlert, showDialog, t, setRemindersAgain]);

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
    setHeading: pickHeading,
    hasBalance,
    setHasBalance,
    owedWay,
    setOwedWay,
    balance,
    /** Why the balance turns Add or Update off, shown under its field (B162); none while it is fine. */
    balanceError,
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
    /**
     * The balance field's label (owner A3): the day defaults to today, so it reads "Balance today"
     * while it is; another day picked, or "From the start", and it is the plain "Balance".
     */
    balanceLabel: t(savedDay === todayIsoDay() ? 'accounts.balanceTodayLabel' : 'accounts.balance'),
    /** The default account's name: a person's balance already there goes through it. */
    /** Paying is fixed off on a priced account and on for the default one. */
    paysLocked: priced || isDefault,
    /** A12: a new loan or card (not a person) may set its repayment. */
    repayOffered,
    repayAmount,
    /** Why the repayment turns Add off, shown under its field (B21); none while it is fine. */
    repayError,
    setRepayAmount,
    repayEvery,
    setRepayEvery,
    /** The repayment's first day: picked, or 7, 14 or 30 days on from today with how often it repeats. */
    repayNext,
    setRepayNext,
    isValid,
    saving,
    save,
    canMakeDefault,
    makeDefault,
    toggleClosed,
  };
};
