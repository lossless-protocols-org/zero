import {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {AccountRuleError, deleteAccount, isAccountNamed, setAccountArchived} from '../../data/services/accountService';
import type {AccountBalance} from '../../data/services/netWorthService';
import {displayAccountName} from '../../i18n/displayNames';
import {navigate} from '../../platform/navigationUtils';
import {appendErrorLog} from '../../platform/errorLog';
import {useDialog} from '../context/DialogContext';

/**
 * Swipe actions on an account row, the same on Money and Debts (board
 * a-swipe): right edits; left deletes, and asks first. An account that any
 * entry, count or plan names cannot be deleted (thesis P7): it can be
 * closed, and then leaves the list once it holds nothing (isListed). The
 * default account is neither deleted nor closed.
 */
export const useAccountRowActions = () => {
  const {t} = useTranslation();
  const {showAlert, showDialog} = useDialog();

  const edit = useCallback((account: AccountBalance) => {
    navigate('AccountFormScreen', {accountId: account.accountId});
  }, []);

  const remove = useCallback(
    async (account: AccountBalance) => {
      const name = displayAccountName(account.name, t);
      if (account.isDefault) {
        await showAlert({type: 'info', message: t('accounts.defaultCannotBeDeleted')});
        return;
      }
      try {
        if (await isAccountNamed(account.accountId)) {
          if (!account.active) {
            await showAlert({type: 'info', message: t('accounts.inUseClosed', {name})});
            return;
          }
          if (
            await showDialog({
              type: 'warning',
              tone: 'danger',
              message: t('accounts.inUseCloseAsk', {name}),
              okLabel: t('accounts.closeOk'),
            })
          ) {
            await setAccountArchived(account.accountId, true);
          }
          return;
        }
        if (
          await showDialog({
            type: 'warning',
            tone: 'danger',
            message: t('accounts.deleteAsk', {name}),
            okLabel: t('accounts.deleteOk'),
          })
        ) {
          await deleteAccount(account.accountId);
        }
      } catch (error) {
        const message =
          error instanceof AccountRuleError && error.rule === 'inUse'
            ? t('accounts.inUseClosed', {name})
            : t('accounts.deleteFailed');
        appendErrorLog(error, false);
        await showAlert({type: 'error', message});
      }
    },
    [showAlert, showDialog, t],
  );

  return {edit, remove};
};
