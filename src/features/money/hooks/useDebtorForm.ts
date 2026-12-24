import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectDebtorData} from '../../../store/slices/debtorDataSlice';
import {createDebtor, DebtorNameTakenError, updateDebtorById} from '../../../data/services/debtorService';
import {getAccounts} from '../../../data/services/accountService';
import {appendErrorLog} from '../../../platform/errorLog';
import type {DebtorData} from '../../../domain/types';
import {accountKindKey, cleanAccountKind, isValidAccountKind} from '../../../domain/accounts';
import {nameSchema} from '../../../i18n/validationSchema';
import {displayDebtAccountName} from '../../../i18n/displayNames';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {useReportSaveFailure} from '../../../ui/hooks/useReportFailure';
import type {HeadingChoice} from '../../../ui/molecules/HeadingPicker';
import {DEFAULT_PERSON_COLOR, PERSON_ICON} from '../../../domain/people';
import {useProFeature} from '../../../ui/hooks/useProFeature';

/** The debtor being edited, as read from the database (M19). */
export type EditedDebtor = DebtorData;

/**
 * The person form (free and Pro): their name and the heading they are listed
 * under on Debts (`debtors.type`, the owner's own word; design R20, §19 G6).
 * The headings offered are those in use, first seen first, then Friends and
 * Family. `editing` absent = add.
 */
export const useDebtorForm = (editing?: EditedDebtor) => {
  const {t} = useTranslation();
  const userId = useAppSelector(selectUserId);
  const debtors = useAppSelector(selectDebtorData);
  const [debtorTitle, setDebtorTitle] = useState(editing?.title ?? '');

  /** Each heading in use, by key, with the word it is stored as (an old 'Person' stays 'Person'). */
  const inUse = useMemo(() => {
    const byKey = new Map<string, {label: string; stored: string}>();
    for (const debtor of debtors) {
      const label = cleanAccountKind(displayDebtAccountName(debtor.type, t));
      if (label && !byKey.has(accountKindKey(label))) {
        byKey.set(accountKindKey(label), {label, stored: debtor.type});
      }
    }
    return byKey;
  }, [debtors, t]);

  const headings = useMemo((): HeadingChoice[] => {
    const choices = [...inUse.entries()].map(([key, {label}]) => ({key, label}));
    for (const label of [t('debtsTab.headFriends'), t('debtsTab.headFamily')]) {
      if (!inUse.has(accountKindKey(label))) {
        choices.push({key: accountKindKey(label), label});
      }
    }
    return choices;
  }, [inUse, t]);

  const [heading, setHeading] = useState(() =>
    editing ? cleanAccountKind(displayDebtAccountName(editing.type, t)) : '',
  );

  // Account names are taken too (B20), as on Add person (useAccountForm): one name would stand for
  // a person and an account in every picker. Read once; the form is open for one edit. Null until
  // read: a failed read must not switch the rule off, so Save reads them again (fails closed).
  // With Pro only: Free shows no accounts, so there a hidden account's name ("Cash") is free to use.
  const pro = useProFeature('accounts');
  const [accountNames, setAccountNames] = useState<readonly string[] | null>(null);
  useEffect(() => {
    if (!userId || !pro) {
      return;
    }
    let live = true;
    getAccounts(userId)
      .then(accounts => {
        if (live) {
          setAccountNames(accounts.map(account => account.name));
        }
      })
      .catch((error: unknown) => appendErrorLog(error, false));
    return () => {
      live = false;
    };
  }, [userId, pro]);

  // Debtors are referenced by TITLE in backups; two active "Ravi"s merge on
  // import and their debts land on one person. Refuse the duplicate here (B2).
  const otherTitlesLower = useMemo(
    () =>
      new Set(
        debtors
          .filter(debtor => debtor.debtorStatus && debtor.id !== editing?.id)
          .map(debtor => debtor.title.trim().toLowerCase()),
      ),
    [debtors, editing?.id],
  );
  const trimmedTitle = debtorTitle.trim();
  const typedLower = trimmedTitle.toLowerCase();
  // A name the person already has is never refused (a held account may share it, or an older
  // build allowed it): only a new name must be free of accounts' names.
  const keepsOwnName = editing !== undefined && typedLower === editing.title.trim().toLowerCase();
  const takenByAccount = useCallback(
    (names: readonly string[] | null) =>
      pro && !keepsOwnName && (names ?? []).some(name => name.trim().toLowerCase() === typedLower),
    [pro, keepsOwnName, typedLower],
  );
  // A-10: a name the service refused as taken (this form's list was behind): said on the field as any taken name.
  const [refusedLower, setRefusedLower] = useState<ReadonlySet<string>>(() => new Set());
  const isDuplicate =
    trimmedTitle.length > 0 &&
    (otherTitlesLower.has(typedLower) || refusedLower.has(typedLower) || takenByAccount(accountNames));
  const isValid = nameSchema.isValid(debtorTitle) && !isDuplicate && isValidAccountKind(heading);

  const reportSaveFailure = useReportSaveFailure('debtor.saveFailed');

  // A second tap while the first save is still writing must not add the person twice (M7).
  const savingRef = useRef(false);

  const save = useCallback(async () => {
    if (!isValid || savingRef.current) {
      return;
    }
    savingRef.current = true;
    // The names were not read when the form opened (or not yet): read them now, never skip the rule.
    // A person keeping their own name is never refused, so a failed read must not block that edit.
    if (pro && accountNames === null && trimmedTitle.length > 0 && !keepsOwnName) {
      let names: readonly string[];
      try {
        names = (await getAccounts(userId)).map(account => account.name);
      } catch (error) {
        savingRef.current = false;
        await reportSaveFailure(error);
        return;
      }
      setAccountNames(names);
      if (takenByAccount(names)) {
        savingRef.current = false;
        return; // the field now says the name is taken
      }
    }
    const word = cleanAccountKind(heading);
    // A heading in use keeps the word it is stored as; a new one is stored as typed.
    const type = inUse.get(accountKindKey(word))?.stored ?? word;
    try {
      if (editing) {
        await updateDebtorById(editing.id, trimmedTitle, type);
      } else {
        await createDebtor(trimmedTitle, userId, PERSON_ICON, type, DEFAULT_PERSON_COLOR);
      }
    } catch (error) {
      savingRef.current = false;
      if (error instanceof DebtorNameTakenError) {
        setRefusedLower(refused => new Set(refused).add(typedLower));
        return; // the field now says the name is taken
      }
      await reportSaveFailure(error);
      return;
    }
    leaveSaved(); // the screen underneath reads its debtors again on focus (useFreshWhileFocused)
  }, [
    isValid,
    pro,
    accountNames,
    keepsOwnName,
    takenByAccount,
    typedLower,
    editing,
    heading,
    inUse,
    trimmedTitle,
    userId,
    reportSaveFailure,
  ]);

  return {
    debtorTitle,
    setDebtorTitle,
    headings,
    heading,
    setHeading,
    isDuplicate,
    isValid,
    save,
  };
};
