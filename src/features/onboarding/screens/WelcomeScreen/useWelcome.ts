import {useCallback, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {rerunProducers} from '../../../../pro/producers';
import {countAllRecords, deleteAllData, type RecordCounts} from '../../../../data/services/deleteService';
import {navigate} from '../../../../platform/navigationUtils';
import {useDialog} from '../../../../ui/context/DialogContext';
import {isOnboardedPreference} from '../../../../platform/onboarding';
import {appendErrorLog} from '../../../../platform/errorLog';
import {formatNumber} from '../../../../platform/numberFormat';
import {wipeUserStorage} from '../../../../platform/storageInventory';
import {useAppDispatch} from '../../../../store/hooks';
import {resetSession} from '../../../../store/rootReducer';

type Dialogs = Pick<ReturnType<typeof useDialog>, 'showDialog' | 'showChoice'>;

/** 'delete' for an empty or seeded-only device; otherwise only after an explicit yes. */
const askAboutExistingRecords = async (
  counts: RecordCounts,
  {showDialog, showChoice}: Dialogs,
  t: TFunction,
): Promise<'keep' | 'delete' | 'cancel'> => {
  const confirmDelete = async (message: string) =>
    (await showDialog({
      type: 'warning',
      tone: 'danger',
      message,
      okLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
    }))
      ? 'delete'
      : 'cancel';

  // Seeded rows (the user, categories, currency, default account) are not something the user
  // entered; everything else is, in every table, including ones added after this was written.
  // Only seeded rows = an onboarding left before its end (Personalize writes the user and
  // categories, Choose currency the currency and then the onboarded flag): the user is about to
  // make the same choices again, so nothing they would miss goes unasked.
  if (counts.entered === 0) {
    return 'delete';
  }
  const expenses = counts.byTable['expenses'] ?? 0;
  // `count` picks the plural; the copy prints `countText`, grouped the locale's way ("12,000", I-450).
  const howMany = {count: expenses, countText: formatNumber(expenses)};
  if ((counts.byTable['users'] ?? 0) > 0) {
    const hasTransactions = expenses > 0;
    const keep = await showChoice({
      type: 'info',
      message: hasTransactions ? t('welcome.existingDataPrompt', howMany) : t('welcome.existingRecordsPrompt'),
      okLabel: t('welcome.keepData'),
      cancelLabel: t('welcome.startFresh'),
    });
    if (keep === 'ok') {
      return 'keep';
    }
    // A dismiss (backdrop, back) is not "Start fresh": nothing happens (X1).
    if (keep === 'dismissed') {
      return 'cancel';
    }
    return confirmDelete(
      hasTransactions ? t('welcome.deleteExistingConfirm', howMany) : t('welcome.deleteRecordsConfirm'),
    );
  }
  // No user row: Zero cannot show these records, so keeping is not on offer,
  // but they are never deleted without an explicit yes.
  return confirmDelete(t('welcome.deleteOrphanedConfirm'));
};

export const useWelcome = () => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const {showDialog, showChoice, showAlert} = useDialog();
  const dispatch = useAppDispatch();
  const busyRef = useRef(false);
  const [isBusy, setIsBusy] = useState(false);

  const handleAlreadyUser = useCallback(() => {
    navigate('ExistingUserScreen');
  }, []);

  /**
   * "Get Started" used to wipe the database with no confirmation, on the
   * assumption that a device showing this screen is empty. It is not, when the
   * onboarding flag in MMKV is lost while SQLite still holds everything (a
   * cleared-storage edge, a restore, a bug). One tap then destroyed months of
   * records with nothing on screen to say so (B1).
   *
   * Now: if transactions exist, offer to keep them (straight to Home) and only
   * delete after an explicit second confirmation whose safe default — the
   * backdrop, the back button — is "do nothing". Records that cannot be kept
   * (no user row) are confirmed the same way.
   */
  const handleNewUser = useCallback(async () => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    setIsBusy(true);
    try {
      let counts;
      try {
        counts = await countAllRecords();
      } catch (error) {
        // If we cannot even count, do not guess that the device is empty.
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('welcome.deleteFailed')});
        return;
      }

      const choice = await askAboutExistingRecords(counts, {showDialog, showChoice}, t);
      if (choice === 'keep') {
        isOnboardedPreference.set(true);
        return;
      }
      if (choice === 'cancel') {
        return;
      }

      if (counts.total > 0) {
        try {
          await deleteAllData();
          // 3.0 (P9): no rule is left, so no reminder may stay pending.
          await rerunProducers();
        } catch (error) {
          appendErrorLog(error, false);
          await showAlert({type: 'error', message: t('welcome.deleteFailed')});
          return;
        }
      }
      // A fresh start clears what Delete all clears (audit 2026-11-29): automatic backup left on
      // would otherwise replace the old file with the new, empty record. Kept keys stay.
      try {
        wipeUserStorage();
      } catch (error) {
        appendErrorLog(error, false);
      }
      // The session ends with the data, as after Delete all data (useDataActions): a user id kept
      // from a name saved earlier pointed at a deleted row, and the next name could not be saved (B01).
      dispatch(resetSession());
      navigate('PersonalizeScreen');
    } finally {
      busyRef.current = false;
      setIsBusy(false);
    }
  }, [dispatch, showAlert, showChoice, showDialog, t]);

  return {
    colors,
    isBusy,
    handleAlreadyUser,
    handleNewUser,
  };
};
