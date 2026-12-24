import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Linking} from 'react-native';
import {requestStoragePermission} from '../../../../platform/storagePermission';
import {isValidExportKey} from '../../../../data/backup/export/key';
import {useDialog} from '../../../../ui/context/DialogContext';
import {pick, types, isErrorWithCode, errorCodes} from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import {getAllUsers} from '../../../../data/services/userService';
import {importAllData} from '../../../../data/services/importService';
import {rerunProducers, takeRowsMadeByRules} from '../../../../pro/producers';
import {bootstrapSession} from '../../../../store/bootstrapSession';
import {isOnboardedPreference} from '../../../../platform/onboarding';
import {useAppDispatch} from '../../../../store/hooks';
import {refreshYearsCache} from '../../../../data/services/availableYearsCache';
import {upgradeExportData} from '../../../../data/backup/export/upgrader';
import {isEnvelopeTooNew, type ExportData} from '../../../../data/backup/export/format';
import {appendErrorLog, logRejection} from '../../../../platform/errorLog';
import {validateExportEnvelope} from '../../../../data/backup/export/validate';
import {MAX_IMPORT_BYTES, loadBackupFile} from '../../../../data/backup/import/loadBackupFile';
import {wipeUserStorage} from '../../../../platform/storageInventory';
import {decryptBackup} from '../../../../data/backup/vault';
import {resetSession} from '../../../../store/rootReducer';
import {followToday} from '../../../../store/slices/monthSelectionSlice';

type ImportedData = ExportData;

type EntityStatus = 'pending' | 'syncing' | 'done' | 'error';

interface SyncStatus {
  user: EntityStatus;
  categories: EntityStatus;
  debtors: EntityStatus;
  currencies: EntityStatus;
  expenses: EntityStatus;
  debts: EntityStatus;
  budgets: EntityStatus;
  incomes: EntityStatus;
  accounts: EntityStatus;
  transfers: EntityStatus;
  checkpoints: EntityStatus;
  recurring: EntityStatus;
}

interface SyncStats {
  categories: number;
  expenses: number;
  debtors: number;
  debts: number;
  budgets: number;
  incomes: number;
  accounts: number;
  transfers: number;
  checkpoints: number;
  recurringRules: number;
  autoCreated: number;
  /** What the restore had to change to keep every row: said, never done silently. */
  autoCreatedAccounts: number;
  rejectedTransfers: number;
  rejectedRefunds: number;
  rejectedRules: number;
  /** A-08: a second budget for one month, one whose category is not in the file, or (E-003) one of a kind zero does not have. */
  rejectedBudgets: number;
  reassignedToDefaultAccount: number;
  /** W7: entries the restored rules came due for since the backup, made as the restore ended (Pro). */
  madeByRules: number;
}

const allStatuses = (status: EntityStatus): SyncStatus => ({
  user: status,
  categories: status,
  debtors: status,
  currencies: status,
  expenses: status,
  debts: status,
  budgets: status,
  incomes: status,
  accounts: status,
  transfers: status,
  checkpoints: status,
  recurring: status,
});

// `as const` keeps the values literal so t() type-checks the keys; one entry per LoadedBackup reason.
const IMPORT_FAILURE_MESSAGE_KEY = {
  invalidPath: 'existingUser.invalidFilePath',
  tooLarge: 'existingUser.fileTooLarge',
  invalidJson: 'existingUser.invalidJson',
  unreadable: 'existingUser.fileUnreadable',
} as const;

/**
 * The line under the upload button, kept as a key and rendered with t() on
 * every render: a translated string in state stayed in the language it was
 * first shown in (audit 2026-11-08 §3.13).
 */
type UploadMessageKey =
  | 'existingUser.chooseFile'
  | (typeof IMPORT_FAILURE_MESSAGE_KEY)[keyof typeof IMPORT_FAILURE_MESSAGE_KEY]
  | 'existingUser.invalidExport'
  | 'existingUser.invalidKey'
  | 'existingUser.newerVersion'
  | 'existingUser.restoring'
  | 'existingUser.writingData'
  | 'existingUser.allDataSynced'
  | 'existingUser.syncError'
  | 'existingUser.enterPassphrase'
  | 'existingUser.unlocking'
  | 'existingUser.wrongPassphrase';

/** What each refusal of an encrypted file says (3.0, P10). */
const DECRYPT_FAILURE_MESSAGE_KEY = {
  wrongPassphrase: 'existingUser.wrongPassphrase',
  notBackup: 'existingUser.invalidExport',
  newerFormat: 'existingUser.newerVersion',
  damaged: 'existingUser.fileUnreadable',
  unavailable: 'existingUser.fileUnreadable',
} as const;

/** An encrypted backup that was picked and waits for its passphrase. */
interface LockedBackup {
  base64: string;
  name: string | null;
}

/** The lines that refuse the picked file: said in red under the card, not as its title (F03). */
const REFUSAL_KEYS: ReadonlySet<UploadMessageKey> = new Set<UploadMessageKey>([
  ...Object.values(IMPORT_FAILURE_MESSAGE_KEY),
  'existingUser.invalidExport',
  'existingUser.invalidKey',
  'existingUser.newerVersion',
  'existingUser.wrongPassphrase',
]);

interface UploadMessage {
  key: UploadMessageKey;
  params?: {maxMb: number; sizeMb: number};
}

const EMPTY_STATS: SyncStats = {
  categories: 0,
  expenses: 0,
  debtors: 0,
  debts: 0,
  budgets: 0,
  incomes: 0,
  accounts: 0,
  transfers: 0,
  checkpoints: 0,
  recurringRules: 0,
  autoCreated: 0,
  autoCreatedAccounts: 0,
  rejectedTransfers: 0,
  rejectedRefunds: 0,
  rejectedRules: 0,
  rejectedBudgets: 0,
  reassignedToDefaultAccount: 0,
  madeByRules: 0,
};

export const useExistingUser = () => {
  const colors = useThemeColors();
  const dispatch = useAppDispatch();
  const {showDialog} = useDialog();
  const {t} = useTranslation();

  const [fileName, setFileName] = useState<string | null>(null);
  const [uploadMessage, setUploadMessage] = useState<UploadMessage>({key: 'existingUser.chooseFile'});
  const [isSyncing, setIsSyncing] = useState(false);
  // From the moment the picker hands a file back until it is restored, refused or waits for its passphrase:
  // reading and checking a large file takes a while, and the screen must not be left meanwhile (ONB-014).
  const [isOpening, setIsOpening] = useState(false);
  const [isSyncComplete, setIsSyncComplete] = useState(false);
  const [syncFailed, setSyncFailed] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(allStatuses('pending'));
  const [syncStats, setSyncStats] = useState<SyncStats>(EMPTY_STATS);
  const [locked, setLocked] = useState<LockedBackup | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  // Read before anything is awaited: a second tap in the same frame must not open (and restore) twice.
  const unlockingNow = useRef(false);
  // The same for the card: a second tap before the picker returns must not ask for a second picker (B134).
  const pickingNow = useRef(false);

  // The restored user's session, as the app shell starts any session; each
  // screen then loads its own month and lists on focus.
  const refreshStores = async () => {
    await dispatch(bootstrapSession());
    // resetSession cut the months on the day that applied before the restore; bootstrapSession
    // has just read the restored one. Move to the month today is in, as a cold start does (F16).
    dispatch(followToday());
  };

  const importData = async () => {
    if (pickingNow.current) {
      return;
    }
    pickingNow.current = true;
    try {
      // A finished restore stays on screen (and Continue on) until another file is consented to (F17);
      // a failed one is cleared now, so its name and "failed" do not sit beside the new attempt.
      if (!isSyncComplete) {
        setFileName(null);
        setSyncFailed(false);
        setSyncStatus(allStatuses('pending'));
        setSyncStats(EMPTY_STATS);
      }
      const storagePermissionGranted = await requestStoragePermission();

      if (!storagePermissionGranted) {
        const confirmed = await showDialog({
          type: 'warning',
          message: t('existingUser.storagePermissionRequired'),
          okLabel: t('common.openSettings'),
        });
        if (confirmed) {
          logRejection(Linking.openSettings());
        }
        return;
      }

      let result;
      try {
        result = await pick({
          type: [types.allFiles],
          allowMultiSelection: false,
        });
      } catch (pickError) {
        // Cancelled, or the picker says one is already open: no file was chosen and nothing failed (B134).
        if (
          isErrorWithCode(pickError) &&
          (pickError.code === errorCodes.OPERATION_CANCELED || pickError.code === errorCodes.IN_PROGRESS)
        ) {
          return;
        }
        throw pickError;
      }

      const {0: res} = result;
      // Another file was chosen: a locked one that waited for its passphrase is put down (B126).
      setLocked(null);
      setIsOpening(true);
      setUploadMessage({key: 'existingUser.unlocking'});
      const loaded = await loadBackupFile(
        {uri: res.uri, name: res.name, size: res.size, error: res.error},
        (path, encoding) => RNFS.readFile(path, encoding),
      );
      if (!loaded.ok) {
        if (loaded.reason === 'unreadable') {
          // The cause's text can quote the file's display name (iOS); appendErrorLog scrubs it (M8).
          appendErrorLog(loaded.cause, false);
        } else if (loaded.reason === 'invalidPath') {
          appendErrorLog(new Error('import: the picker returned an undecodable uri'), false);
        }
        setUploadMessage({
          key: IMPORT_FAILURE_MESSAGE_KEY[loaded.reason],
          params: {
            maxMb: MAX_IMPORT_BYTES / (1024 * 1024),
            sizeMb:
              loaded.reason === 'tooLarge' && loaded.sizeBytes !== undefined
                ? // To one decimal, rounded up: a file just over the limit must not read as the limit (B130).
                  Math.ceil((loaded.sizeBytes * 10) / (1024 * 1024)) / 10
                : 0,
          },
        });
        return;
      }
      if (loaded.kind === 'encrypted') {
        // 3.0 (P10): an automatic backup. Nothing is touched until it opens with the passphrase.
        setLocked({base64: loaded.base64, name: res.name});
        setUploadMessage({key: 'existingUser.enterPassphrase'});
        return;
      }
      await restore(loaded.json, res.name);
    } catch (error) {
      failed(error);
    } finally {
      pickingNow.current = false;
      setIsOpening(false);
    }
  };

  /** Logs why a restore failed and says so; the data is untouched (the import is one transaction). */
  const failed = (error: unknown) => {
    // The on-screen message already says it failed; the log keeps the cause
    // so Diagnostics can show it (nothing else records import failures).
    appendErrorLog(error, false);
    setIsSyncing(false);
    setSyncStatus(allStatuses('error'));
    setSyncFailed(true);
    setUploadMessage({key: 'existingUser.syncError'});
  };

  /** Opens the picked encrypted backup with `passphrase`, then restores it like a JSON backup. */
  const unlock = async (passphrase: string) => {
    if (!locked || unlockingNow.current) {
      return;
    }
    unlockingNow.current = true;
    setUnlocking(true);
    setUploadMessage({key: 'existingUser.unlocking'});
    try {
      const opened = await decryptBackup(locked.base64, passphrase);
      if (!opened.ok) {
        setUploadMessage({key: DECRYPT_FAILURE_MESSAGE_KEY[opened.reason]});
        return;
      }
      let json: unknown;
      try {
        json = JSON.parse(opened.text);
      } catch {
        setUploadMessage({key: 'existingUser.invalidJson'});
        return;
      }
      const {name} = locked;
      setLocked(null);
      await restore(json, name);
    } catch (error) {
      failed(error);
    } finally {
      unlockingNow.current = false;
      setUnlocking(false);
    }
  };

  /** Puts the picked encrypted file down without opening it. */
  const cancelUnlock = () => {
    setLocked(null);
    setUploadMessage({key: 'existingUser.chooseFile'});
  };

  /** Validates a parsed backup and, with consent, replaces the data with it. */
  const restore = async (json: unknown, name: string | null) => {
    try {
      const validation = validateExportEnvelope(json);
      if (!validation.success || !validation.data) {
        // The validator's text names the field ("expenses[3].amount must be a
        // number") in English: Diagnostics keeps it, the screen says it in the
        // user's language (audit §3.13). It holds paths and rules, never values.
        appendErrorLog(new Error(`import: ${validation.error ?? 'invalid export'}`), false);
        setUploadMessage({key: 'existingUser.invalidExport'});
        return;
      }

      const envelope = validation.data;
      if (!isValidExportKey(envelope.key)) {
        setUploadMessage({key: 'existingUser.invalidKey'});
        return;
      }
      // A file from a newer app can carry data this build cannot restore;
      // importing it anyway would drop that data silently (B8).
      if (isEnvelopeTooNew(envelope.version)) {
        setUploadMessage({key: 'existingUser.newerVersion'});
        return;
      }

      const data: ImportedData = upgradeExportData(envelope);

      // The file is valid — only NOW may existing data be touched, and only
      // with consent. The wipe itself happens inside importAllData's single
      // transaction, so cancelling here (or a failure later) loses nothing.
      const existingUsers = await getAllUsers();
      if (existingUsers.length > 0) {
        const confirmed = await showDialog({
          type: 'warning',
          tone: 'danger',
          message: t('existingUser.replaceDataWarning'),
          okLabel: t('existingUser.replaceOk'),
        });
        if (!confirmed) {
          // Nothing was touched; the line under the button must not still say "Opening the backup…".
          setUploadMessage({key: 'existingUser.chooseFile'});
          return;
        }
      }

      // Only now does the screen give up an earlier restore: the new one is about to replace it.
      setIsSyncComplete(false);
      setSyncFailed(false);
      setSyncStatus(allStatuses('pending'));
      setSyncStats(EMPTY_STATS);
      setFileName(name ?? 'data.json');
      setUploadMessage({key: 'existingUser.restoring'});
      setIsSyncing(true);

      // Each row turns "syncing" as its group is prepared, and every row turns
      // "done" only once the single batch has committed (L3): a 20k restore
      // shows progress instead of a frozen list.
      const {userId, stats} = await importAllData(data, phase => {
        if (phase === 'committed') {
          setSyncStatus(allStatuses('done'));
          return;
        }
        if (phase === 'writing') {
          // One native call writes everything; nothing can repaint until it returns.
          setUploadMessage({key: 'existingUser.writingData'});
          return;
        }
        setSyncStatus(prev => ({...prev, [phase]: 'syncing'}));
      });

      // The restored data replaced everything: what was derived from the old
      // data goes before the stores load the new (audit §3.10).
      try {
        wipeUserStorage();
      } catch (error) {
        appendErrorLog(error, false);
      }
      dispatch(resetSession());

      // Refetch failures must not mark a committed import as failed, and a
      // failing year-cache rebuild must not block the store refresh (or Home
      // would open on the user the import just replaced). Both run; each
      // failure goes to Diagnostics.
      const refreshes = await Promise.allSettled([
        // The year cache is keyed by user id and the import minted a new one;
        // rebuild it so the month picker reflects the restored data.
        refreshYearsCache(userId),
        refreshStores(),
        // 3.0 (P9): the restored rules replace the old ones; what is made and reminded follows now,
        // so no reminder of a rule that is gone stays pending until the next open.
        rerunProducers(),
      ]);
      for (const outcome of refreshes) {
        if (outcome.status === 'rejected') {
          appendErrorLog(outcome.reason, false);
        }
      }
      // The restored rules ran at once (with Pro) and made what came due since the backup: said, never silent (W7).
      // Counted for the user the import minted, so rows a pass already running made for it are told too (A-05).
      const madeByRules = takeRowsMadeByRules(userId);

      setSyncStats({
        categories: stats.categories,
        expenses: stats.expenses,
        debtors: stats.debtors,
        debts: stats.debts,
        budgets: stats.budgets,
        incomes: stats.incomes,
        accounts: stats.accounts,
        transfers: stats.transfers,
        checkpoints: stats.checkpoints,
        recurringRules: stats.recurringRules,
        autoCreated: stats.autoCreatedCategories + stats.autoCreatedDebtors,
        autoCreatedAccounts: stats.autoCreatedAccounts,
        rejectedTransfers: stats.rejectedTransfers,
        rejectedRefunds: stats.rejectedRefunds,
        rejectedRules: stats.rejectedRules,
        rejectedBudgets: stats.rejectedBudgets,
        reassignedToDefaultAccount: stats.reassignedToDefaultAccount,
        madeByRules,
      });
      setIsSyncing(false);
      setIsSyncComplete(true);
      setUploadMessage({key: 'existingUser.allDataSynced'});
    } catch (error) {
      failed(error);
    }
  };

  const reUpload = async () => {
    // No pre-wipe: importData validates the new file and swaps data
    // atomically, so a cancelled picker or bad file can't lose anything.
    // Nor is the finished restore dropped here: restore() does that once the new file is consented to.
    setLocked(null);
    await importData();
  };

  const handleContinue = async () => {
    isOnboardedPreference.set(true);
  };

  return {
    colors,
    importData,
    fileName,
    uploadMessage: t(uploadMessage.key, uploadMessage.params),
    /** Why the picked file was refused, or null: shown in red under the card (F03). */
    uploadError: REFUSAL_KEYS.has(uploadMessage.key) ? t(uploadMessage.key, uploadMessage.params) : null,
    reUpload,
    handleContinue,
    isSyncing,
    /** A picked file is being read and checked: nothing written yet, but the screen is held (ONB-014). */
    isOpening,
    isSyncComplete,
    syncError: syncFailed ? t('existingUser.syncFailed') : null,
    syncStatus,
    syncStats,
    /** An encrypted backup was picked: the screen asks for its passphrase. */
    needsPassphrase: locked !== null,
    unlocking,
    unlock,
    cancelUnlock,
  };
};
