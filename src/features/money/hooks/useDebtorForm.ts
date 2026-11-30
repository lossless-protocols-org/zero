import {useCallback, useMemo, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectDebtorData} from '../../../store/slices/debtorDataSlice';
import {createDebtor, updateDebtorById} from '../../../data/services/debtorService';
import type {DebtorData} from '../../../domain/types';
import {accountKindKey, cleanAccountKind, isValidAccountKind} from '../../../domain/accounts';
import {nameSchema} from '../../../i18n/validationSchema';
import {displayDebtAccountName} from '../../../i18n/displayNames';
import {goBack} from '../../../platform/navigationUtils';
import {useReportSaveFailure} from '../../../ui/hooks/useReportFailure';
import type {HeadingChoice} from '../../../ui/molecules/HeadingPicker';

/** The debtor being edited, as read from the database (M19). */
export type EditedDebtor = DebtorData;

/** A new person's tile, as the free app has always drawn a person. */
const PERSON_ICON = 'user';
const PERSON_COLOR = '#3A85B5';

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
  const isDuplicate = trimmedTitle.length > 0 && otherTitlesLower.has(trimmedTitle.toLowerCase());
  const isValid = nameSchema.isValid(debtorTitle) && !isDuplicate && isValidAccountKind(heading);

  const reportSaveFailure = useReportSaveFailure('debtor.saveFailed');

  // A second tap while the first save is still writing must not add the person twice (M7).
  const savingRef = useRef(false);

  const save = useCallback(async () => {
    if (!isValid || savingRef.current) {
      return;
    }
    savingRef.current = true;
    const word = cleanAccountKind(heading);
    // A heading in use keeps the word it is stored as; a new one is stored as typed.
    const type = inUse.get(accountKindKey(word))?.stored ?? word;
    try {
      if (editing) {
        await updateDebtorById(editing.id, trimmedTitle, type);
      } else {
        await createDebtor(trimmedTitle, userId, PERSON_ICON, type, PERSON_COLOR);
      }
    } catch (error) {
      savingRef.current = false;
      await reportSaveFailure(error);
      return;
    }
    goBack(); // the screen underneath reads its debtors again on focus (useFreshWhileFocused)
  }, [isValid, editing, heading, inUse, trimmedTitle, userId, reportSaveFailure]);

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
