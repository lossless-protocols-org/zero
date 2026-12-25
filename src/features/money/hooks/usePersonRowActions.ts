import {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {DebtorInUseError, deleteDebtorById} from '../../../data/services/debtorService';
import {navigate} from '../../../platform/navigationUtils';
import {appendErrorLog} from '../../../platform/errorLog';
import {useDialog} from '../../../ui/context/DialogContext';

/**
 * Swipe actions on a person's row on Debts (board a-swipe): right edits
 * their name and heading; left deletes a person with no entries, asking
 * first. A person with entries is refused at once, with the reason and no
 * question first (as an account is): each entry moved one of the user's
 * accounts (design §19 G2, G15; thesis P7).
 */
export const usePersonRowActions = () => {
  const {t} = useTranslation();
  const {showAlert, showDialog} = useDialog();

  const edit = useCallback((debtorId: string) => {
    navigate('UpdateDebtorScreen', {debtorId});
  }, []);

  /** True when the person was deleted. */
  const remove = useCallback(
    async (person: {id: string; name: string; entries: number}): Promise<boolean> => {
      const refuse = async () => {
        await showAlert({type: 'info', message: t('debtsTab.personInUse', {name: person.name})});
        return false;
      };
      if (person.entries > 0) {
        return refuse();
      }
      const confirmed = await showDialog({
        type: 'warning',
        tone: 'danger',
        message: t('debtor.deleteConfirm', {name: person.name}),
        okLabel: t('debtor.deleteOk'),
      });
      if (!confirmed) {
        return false;
      }
      try {
        await deleteDebtorById(person.id);
        return true;
      } catch (error) {
        // An entry added since the list was read: the service is the backstop.
        if (error instanceof DebtorInUseError) {
          return refuse();
        }
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('debts.actionFailed')});
        return false;
      }
    },
    [showAlert, showDialog, t],
  );

  return {edit, remove};
};
