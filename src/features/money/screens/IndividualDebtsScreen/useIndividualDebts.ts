import {useAppDispatch, useAppSelector} from '../../../../store/hooks';
import {useCallback} from 'react';
import {fetchDebtsByDebtor, selectDebtsOf} from '../../../../store/slices/debtDataSlice';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {DebtorInUseError, deleteDebtorById} from '../../../../data/services/debtorService';
import {RouteProp, useFocusEffect} from '@react-navigation/native';
import {useFreshWhileFocused} from '../../../../ui/hooks/useFreshWhileFocused';
import type {HomeStackParamList} from '../../../../navigation/types';
import {appendErrorLog} from '../../../../platform/errorLog';
import {selectDebtorData} from '../../../../store/slices/debtorDataSlice';
import {
  clearIndividualDebtor,
  fetchIndividualDebtor,
  selectIndividualDebtorData,
} from '../../../../store/slices/individualDebtorDataSlice';
import {useDialog} from '../../../../ui/context/DialogContext';
import {useDebtDelete} from '../../../../ui/hooks/useDebtDelete';
import {useTranslation} from 'react-i18next';

export type IndividualDebtsScreenRouteProp = RouteProp<HomeStackParamList, 'IndividualDebtsScreen'>;

/**
 * What the person screen does beyond reading the person (usePersonDetail,
 * D7): the person's name at once, deleting a row or the person, Settle up
 * and editing the person.
 */
export const useIndividualDebts = (route: IndividualDebtsScreenRouteProp) => {
  const dispatch = useAppDispatch();
  const {showDialog, showAlert} = useDialog();
  const deleteDebt = useDebtDelete();
  const {t} = useTranslation();
  const {debtorId} = route.params;
  // Only this person's debts: another person's, still loaded, read as none (audit §3.11).
  const individualDebts = useAppSelector(state => selectDebtsOf(state, debtorId));
  const individualDebtor = useAppSelector(selectIndividualDebtorData);
  // The store is cleared on focus so the previous debtor never flashes; until
  // the fetch lands, the Debts list (already loaded) has the same row (M19).
  const listedDebtor = useAppSelector(state => selectDebtorData(state).find(debtor => debtor.id === debtorId));
  const debtorName = individualDebtor?.title ?? listedDebtor?.title ?? '';

  /**
   * Deletes one row after asking (a debt has no undo window). A let-go row names the expense or money in
   * it deletes too (D-M); a settlement's question says it is not edited, only deleted (D6).
   */
  const handleDeleteDebt = useCallback(
    async (debtId: string, settlement = false, amount = 0): Promise<void> => {
      await deleteDebt({id: debtId, amount, settlement});
      // A success shows through the person screen's own read (usePersonDetail).
    },
    [deleteDebt],
  );

  /**
   * Deletes a person with no entries, asking first. A person with entries is
   * refused at once, with the reason (design §19 G2, G15; thesis P7).
   */
  const handleDeleteDebtor = useCallback(async () => {
    const refuse = () => showAlert({type: 'info', message: t('debtsTab.personInUse', {name: debtorName})});
    if (individualDebts.length > 0) {
      await refuse();
      return;
    }
    const confirmed = await showDialog({
      type: 'warning',
      tone: 'danger',
      message: t('debtor.deleteConfirm', {name: debtorName}),
      okLabel: t('debtor.deleteOk'),
    });
    if (!confirmed) {
      return;
    }
    try {
      await deleteDebtorById(debtorId);
    } catch (error) {
      // An entry added since the screen was read: the service is the backstop.
      if (error instanceof DebtorInUseError) {
        await refuse();
        return;
      }
      appendErrorLog(error, false);
      await showAlert({type: 'error', message: t('debts.actionFailed')});
      return;
    }
    goBack(); // Money reads its debtors and debts again on focus
  }, [debtorId, debtorName, individualDebts.length, showAlert, showDialog, t]);

  /** Settle up (board a-settle): paid back, or let go. The screen offers it only while something stands. */
  const handleSettle = useCallback(() => {
    navigate('SettleScreen', {debtorId});
  }, [debtorId]);

  const handleUpdateDebtor = useCallback(() => {
    navigate('UpdateDebtorScreen', {debtorId});
  }, [debtorId]);

  // Another person's name must never show under this one's: cleared on focus, before the read.
  useFocusEffect(
    useCallback(() => {
      dispatch(clearIndividualDebtor());
    }, [dispatch]),
  );
  useFreshWhileFocused(
    useCallback(() => {
      void dispatch(fetchDebtsByDebtor(debtorId));
      void dispatch(fetchIndividualDebtor(debtorId));
    }, [debtorId, dispatch]),
    ['debts', 'debtors'],
  );

  return {debtorName, debtorId, handleDeleteDebt, handleDeleteDebtor, handleSettle, handleUpdateDebtor};
};
