import {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {deleteDebtById} from '../../data/services/debtService';
import {appendErrorLog} from '../../platform/errorLog';
import {useDialog} from '../context/DialogContext';
import {useFormatAmount} from './useFormatAmount';
import {useLinkedConfirm} from './useLinkedConfirm';

/** The debt row to delete: a settlement says so in its question (D6). */
interface DebtToDelete {
  id: string;
  amount: number;
  settlement: boolean;
}

/**
 * Deletes one debt row after asking (a debt has no undo window). A row
 * written with a let-go settlement asks once, naming the expense or money
 * in that goes with it (D-M); any other row asks its own question: a
 * settlement's names what it is and its amount (D6: a settlement is not
 * edited, only deleted). Resolves true once the row is gone.
 */
export const useDebtDelete = () => {
  const {t} = useTranslation();
  const {showDialog, showAlert} = useDialog();
  const confirmLinked = useLinkedConfirm();
  const formatAmount = useFormatAmount();

  return useCallback(
    async (debt: DebtToDelete): Promise<boolean> => {
      const linked = await confirmLinked({kind: 'debt', id: debt.id}, 'delete');
      const confirmed =
        linked === 'unlinked'
          ? await showDialog(
              debt.settlement
                ? {
                    type: 'warning',
                    tone: 'danger',
                    message: t('debts.settlementDeleteConfirm', {amount: formatAmount(Math.abs(debt.amount))}),
                    okLabel: t('debts.settlementDeleteOk'),
                  }
                : {type: 'warning', tone: 'danger', message: t('debt.deleteConfirm'), okLabel: t('debt.deleteOk')},
            )
          : linked === 'confirmed';
      if (!confirmed) {
        return false;
      }
      try {
        await deleteDebtById(debt.id);
      } catch (error) {
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('debts.actionFailed')});
        return false;
      }
      return true;
    },
    [confirmLinked, formatAmount, showAlert, showDialog, t],
  );
};
