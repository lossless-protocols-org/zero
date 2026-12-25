import {useCallback} from 'react';
import {Linking} from 'react-native';
import {useTranslation} from 'react-i18next';
import {useAppDispatch} from '../../../store/hooks';
import {resetSession} from '../../../store/rootReducer';
import {useDialog} from '../../../ui/context/DialogContext';
import {retryMigrations} from '../../../data/startup';
import {rerunProducers} from '../../../pro/producers';
import {deleteAllData} from '../../../data/services/deleteService';
import type {ExportOutcome} from '../../../data/backup/export/exportFiles';
import {isOnboardedPreference} from '../../../platform/onboarding';
import {wipeUserStorage} from '../../../platform/storageInventory';
import {appendErrorLog} from '../../../platform/errorLog';

/**
 * Settings' Data section: export results, delete everything, retry a failed
 * data migration, and the storage permission an export may need.
 */
export const useDataActions = () => {
  const {t} = useTranslation();
  const dispatch = useAppDispatch();
  const {showDialog, showChoice, showAlert} = useDialog();

  /**
   * Delete-everything flow, with the backup step treated as a real gate.
   *
   * This used to `await exportFn()` for its side effects only and then wipe
   * regardless: a denied Android storage permission, a failed write, or a
   * dismissed iOS share sheet all left the user believing they had a backup
   * while their data was permanently destroyed. Since there is no telemetry,
   * nobody would ever have heard about it.
   *
   * Now: asking for a backup that does not get saved ABORTS the delete. The
   * user can retry or explicitly choose Skip, which is a deliberate,
   * backup-free deletion rather than an accidental one.
   */
  const handleDeleteAllData = useCallback(
    async (exportFn?: () => Promise<ExportOutcome>) => {
      const backupChoice = await showChoice({
        type: 'info',
        message: t('settings.deleteBackupPrompt'),
        okLabel: t('settings.export'),
        cancelLabel: t('common.skip'),
      });
      // A dismiss (backdrop, back) is not "Skip": the delete stops here (X1).
      if (backupChoice === 'dismissed') {
        return;
      }

      if (backupChoice === 'ok' && exportFn) {
        const outcome = await exportFn();
        if (outcome !== 'saved') {
          // 'failed' has already surfaced its own error (or the storage-permission
          // dialog); 'cancelled' means the user backed out of the share sheet.
          // Either way there is no backup, so stop before the irreversible step.
          await showAlert({
            type: 'error',
            message: t('settings.deleteBackupFailed'),
          });
          return;
        }
      }

      const confirmed = await showDialog({
        type: 'warning',
        tone: 'danger',
        message: t('settings.deleteConfirm'),
        okLabel: t('settings.deleteAllOk'),
      });
      if (!confirmed) return;

      try {
        await deleteAllData();
      } catch (error) {
        // Never leave the user on a "deleted" screen with their data intact.
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('settings.deleteFailed')});
        return;
      }
      // The session ends before anything else is awaited (SET-1): the wipe has
      // queued reads of the emptied tables, and the flag stops them
      // (store/followSession) before they can report a missing user. The flag
      // also has the onboarding stack replace the screens that would re-read
      // the emptied store.
      isOnboardedPreference.set(false);
      // The data is gone; what was derived from it goes too (audit §3.10).
      try {
        wipeUserStorage();
      } catch (error) {
        appendErrorLog(error, false);
      }
      dispatch(resetSession());
      // 3.0 (P9): no rule is left, so no reminder may stay pending. The delete
      // already happened: a failure here is logged, not reported as a failed delete.
      try {
        await rerunProducers();
      } catch (error) {
        appendErrorLog(error, false);
      }
    },
    [dispatch, showAlert, showChoice, showDialog, t],
  );

  const handleExportResult = useCallback(
    async (success: boolean, message?: string, savedAs?: string) => {
      if (success) {
        // BK4: name the file where zero put it (Android: Downloads); after the iOS share sheet, the person chose.
        await showAlert({
          type: 'success',
          message: savedAs ? t('settings.exportSavedAndroid', {fileName: savedAs}) : t('settings.exportSharedIos'),
        });
        // B131: the file is saved, but it is bigger than this version restores. Said after the success, never instead of it.
        if (message) {
          await showAlert({type: 'warning', message});
        }
      } else {
        await showAlert({
          type: 'error',
          message: message ?? t('settings.exportError'),
        });
      }
    },
    [showAlert, t],
  );

  const handleRetryMigrations = useCallback(async (): Promise<boolean> => {
    const succeeded = await retryMigrations();
    await showAlert({
      type: succeeded ? 'success' : 'error',
      message: succeeded ? t('settings.dataWarningRetrySucceeded') : t('settings.dataWarningRetryFailed'),
    });
    return succeeded;
  }, [showAlert, t]);

  const requestStorageViaDialog = useCallback(async () => {
    const confirmed = await showDialog({
      type: 'warning',
      message: t('settings.storagePermission'),
      okLabel: t('common.openSettings'),
    });
    if (confirmed) {
      // Some OEM builds have no Settings activity to open; keep the cause in Diagnostics.
      await Linking.openSettings().catch((error: unknown) => {
        appendErrorLog(error, false);
      });
    }
  }, [showDialog, t]);

  return {
    deleteAllData: handleDeleteAllData,
    onExportResult: handleExportResult,
    retryMigrations: handleRetryMigrations,
    requestStorageViaDialog,
  };
};
