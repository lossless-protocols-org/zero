import {useCallback, useRef} from 'react';
import {useTranslation} from 'react-i18next';
import type {ParseKeys} from 'i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {appendErrorLog} from '../../../platform/errorLog';
import type {Entitlement} from '../../../pro/schema';
import {useDialog} from '../../../ui/context/DialogContext';
import {useEntitlement} from '../../../ui/hooks/useEntitlement';
import {useKeptProData} from '../../../ui/hooks/useKeptProData';
import {useProActions} from '../../../ui/hooks/useProActions';
import {useProStatus} from '../../../ui/hooks/useProStatus';
import {countKeptProDataByKind, type KeptKindCount} from '../../../data/services/proDataService';
import type {ExportOutcome} from '../../../data/backup/export/exportFiles';

/** How each kind of kept row is counted in words ("3 accounts"); a kind not listed is not named. */
const KEPT_WORDS: Readonly<Record<string, ParseKeys>> = {
  accounts: 'pro.keptAccounts',
  transfers: 'pro.keptTransfers',
  checkpoints: 'pro.keptCheckpoints',
  incomeCategories: 'pro.keptIncomeCategories',
  recurring: 'pro.keptRecurring',
  monthStart: 'pro.keptMonthStart',
};

/** States in which a store subscription exists that the user may want to change or cancel. */
const HAS_SUBSCRIPTION: ReadonlyArray<Entitlement['state']> = ['trial', 'subscribed', 'grace', 'onHold'];

/**
 * The zero Pro section of Settings (3.0): the one upgrade entry, with a line
 * that says where the purchase stands; Restore; the store's page for a
 * subscription; and, when rows exist that only Pro shows, how many and their
 * removal (law L9).
 */
export const useProRows = () => {
  const {t} = useTranslation();
  const {showAlert, showChoice, showDialog} = useDialog();
  const entitlement = useEntitlement();
  const {restore, restoring, manageSubscription} = useProActions();
  const kept = useKeptProData();

  const status = useProStatus(entitlement);

  const openUpgrade = useCallback(() => {
    void SheetManager.show('upgrade-sheet');
  }, []);

  const explainKept = useCallback(() => showAlert({type: 'info', message: t('pro.keptBody')}), [showAlert, t]);

  const listOf = useCallback(
    (kinds: readonly KeptKindCount[]): string =>
      kinds
        .flatMap(({kind, count}) => {
          const words = KEPT_WORDS[kind];
          return words ? [t(words, {count})] : [];
        })
        .join(', '),
    [t],
  );

  /**
   * "Remove Pro data" as ZERO_3.0_ENTITLEMENT.md §6 has it: the counts first
   * ("Pro data kept: 3 accounts, 12 moves, 4 recurring entries"), with a
   * backup offered first; a backup asked for and not saved stops it, as Delete
   * all data does. Then one more confirm, since it cannot be undone. Only a
   * Remove tap removes anything: a dismissed dialog never does.
   */
  const removing = useRef(false);
  const removeKept = useCallback(
    async (exportFn?: () => Promise<ExportOutcome>): Promise<void> => {
      if (removing.current) {
        return;
      }
      removing.current = true;
      try {
        let list = '';
        try {
          list = listOf(await countKeptProDataByKind());
        } catch (error) {
          // Not knowing the counts must not remove blind: say it failed, nothing changed.
          appendErrorLog(error, false);
          await showAlert({type: 'error', message: t('pro.keptRemoveFailed')});
          return;
        }
        const backupChoice = await showChoice({
          type: 'info',
          message: t('pro.keptRemoveAsk', {list}),
          okLabel: t('settings.export'),
          cancelLabel: t('common.skip'),
        });
        // A dismiss (backdrop, back) is not "Skip": nothing is removed (X1).
        if (backupChoice === 'dismissed') {
          return;
        }
        if (backupChoice === 'ok' && exportFn && (await exportFn()) !== 'saved') {
          // 'failed' said why already; 'cancelled' left the share sheet. No backup, so nothing is removed.
          await showAlert({type: 'error', message: t('pro.keptBackupFailed')});
          return;
        }
        const confirmed = await showDialog({
          type: 'warning',
          tone: 'danger',
          message: t('pro.keptRemoveConfirm', {list}),
          okLabel: t('pro.keptRemove'),
          cancelLabel: t('common.cancel'),
        });
        if (!confirmed) {
          return;
        }
        try {
          await kept.remove();
          await showAlert({type: 'success', message: t('pro.keptRemoved')});
        } catch (error) {
          // The removal is one write: it failed whole, so nothing was removed.
          appendErrorLog(error, false);
          await showAlert({type: 'error', message: t('pro.keptRemoveFailed')});
        }
      } finally {
        removing.current = false;
      }
    },
    [kept, listOf, showAlert, showChoice, showDialog, t],
  );

  return {
    status,
    openUpgrade,
    showManage: HAS_SUBSCRIPTION.includes(entitlement.state) || entitlement.alsoSubscribed,
    manageSubscription,
    restore,
    restoring,
    keptCount: kept.count,
    explainKept,
    removeKept,
  };
};
