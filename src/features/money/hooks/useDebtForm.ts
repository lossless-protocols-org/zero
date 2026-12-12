import {useCallback, useMemo, useRef, useState} from 'react';
import {useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {selectCurrencyCode} from '../../../store/slices/currencyDataSlice';
import {createDebt, updateDebtById} from '../../../data/services/debtService';
import {useDebtAccount} from '../../../ui/hooks/useDebtAccount';
import type {DebtData} from '../../../domain/types';
import {createAmountSchema, expenseSchema, optionalTitleSchema} from '../../../i18n/validationSchema';
import {getISODateTime} from '../../../domain/dates';
import {BORROW} from '../../../domain/debtType';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {useLinkedConfirm} from '../../../ui/hooks/useLinkedConfirm';
import {useReportSaveFailure} from '../../../ui/hooks/useReportFailure';

/** The debt being edited, as read from the database (M19). */
export type EditedDebt = DebtData;

/** State and save for the add/edit debt form; `editing` absent = add. */
export const useDebtForm = (debtorId: string, editing?: EditedDebt) => {
  const userId = useAppSelector(selectUserId);
  const currencyCode = useAppSelector(selectCurrencyCode);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [debtName, setDebtName] = useState(editing?.description ?? '');
  const [debtAmount, setDebtAmount] = useState(editing ? String(editing.amount) : '');
  const [createdAt, setCreatedAt] = useState(editing?.date ?? getISODateTime());
  const [debtsType, setDebtsType] = useState(editing?.type ?? BORROW);
  // Pro: the account the money moved through; none chosen means the default account.
  const account = useDebtAccount(editing?.accountId);

  const amountSchema = useMemo(() => createAmountSchema(currencyCode), [currencyCode]);
  const debtAmountError = hasInteracted ? amountSchema.issues(Number(debtAmount)) : [];
  // Adding asks for a description, as 2.8 did. Editing does not: a Move makes a debt with none (IOS-3).
  const nameSchema = editing ? optionalTitleSchema : expenseSchema;
  const isValid = nameSchema.isValid(debtName) && amountSchema.isValid(Number(debtAmount));

  const reportSaveFailure = useReportSaveFailure('debt.saveFailed');
  const confirmLinked = useLinkedConfirm();

  // A second tap while the first save is still writing must not write the debt twice (M7).
  const savingRef = useRef(false);

  const save = useCallback(async () => {
    if (!isValid || savingRef.current) {
      return;
    }
    savingRef.current = true;
    // A let-go settlement row moves its expense or money in too: say so first (D-M).
    const moves =
      editing !== undefined &&
      (Number(debtAmount) !== editing.amount ||
        createdAt !== editing.date ||
        (account.chosen !== undefined && account.chosen !== editing.accountId));
    if (moves && (await confirmLinked({kind: 'debt', id: editing.id}, 'edit')) === 'cancelled') {
      savingRef.current = false;
      return;
    }
    try {
      if (editing) {
        await updateDebtById(editing.id, Number(debtAmount), debtName, createdAt, debtsType, account.chosen);
      } else {
        await createDebt(userId, Number(debtAmount), debtName, debtorId, createdAt, debtsType, {
          accountId: account.chosen ?? null,
        });
      }
    } catch (error) {
      savingRef.current = false;
      await reportSaveFailure(error);
      return;
    }
    leaveSaved(); // the screen underneath reads its debts again on focus (useFreshWhileFocused)
  }, [
    isValid,
    editing,
    userId,
    debtAmount,
    debtName,
    debtorId,
    createdAt,
    debtsType,
    account.chosen,
    confirmLinked,
    reportSaveFailure,
  ]);

  // Gates validation errors until the user leaves the field (see ExpenseEntry).
  const handleAmountBlur = useCallback(() => {
    setHasInteracted(true);
  }, []);

  return {
    account,
    /** The description's rules: required when adding, optional when editing. */
    nameSchema,
    debtName,
    setDebtName,
    debtAmount,
    setDebtAmount,
    createdAt,
    setCreatedAt,
    debtsType,
    setDebtsType,
    debtAmountError,
    isValid,
    handleAmountBlur,
    save,
  };
};
