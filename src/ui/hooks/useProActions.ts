import {useCallback, useRef, useState} from 'react';
import {Platform} from 'react-native';
import {useTranslation} from 'react-i18next';
import {nativeBilling, type Billing} from '../../pro/billing';
import {isPro} from '../../pro/entitlement';
import {restoreAndSay, restoreFoundNothing} from '../../pro/entitlementStore';
import {saysNoStore} from '../../pro/schema';
import {useDialog} from '../context/DialogContext';

/**
 * What a person can do about their purchase from anywhere it is shown (the
 * Settings rows and the upgrade sheet): restore it, and open the store's own
 * page for the subscription. Each says how it went; neither can fail silently.
 *
 * `closeSheet`, from a sheet: it is closed, and gone, before a word is said (G-08). On iOS the
 * app's dialog cannot be presented over the sheet's own Modal; it was refused, and after Close
 * the app took no more taps. From Settings nothing is passed: there is no sheet to close.
 */
export const useProActions = (billing: Billing = nativeBilling, closeSheet?: () => Promise<void>) => {
  const {t} = useTranslation();
  const {showAlert: alert} = useDialog();
  const showAlert = useCallback(
    async (config: Parameters<typeof alert>[0]): Promise<void> => {
      await closeSheet?.();
      await alert(config);
    },
    [alert, closeSheet],
  );
  const [restoring, setRestoring] = useState(false);

  // Set before the first await: a second tap must not ask the store twice.
  const inFlight = useRef(false);

  const restore = useCallback(async (): Promise<void> => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;
    setRestoring(true);
    try {
      // This restore's own answer: a refresh landing meanwhile must not change the words (M5).
      const {entitlement, answer} = await restoreAndSay(billing);
      const answered = restoreFoundNothing(answer);
      if (isPro(entitlement.state)) {
        await showAlert({type: 'success', message: t('pro.restored')});
      } else if (entitlement.state === 'pending') {
        // A purchase was found, and it has not cleared: not "nothing".
        await showAlert({type: 'info', message: t('pro.pending')});
      } else if (entitlement.state === 'onHold') {
        // Play reports a paused plan and a failed payment alike, so its words cover both (B-06).
        const onHoldWords = Platform.OS === 'android' ? 'pro.statusOnHoldPlay' : 'pro.statusOnHold';
        await showAlert({type: 'info', message: t(onHoldWords)});
      } else if (answered) {
        await showAlert({type: 'info', message: t('pro.nothingToRestore')});
      } else if (saysNoStore(answer)) {
        // The GitHub build: there is no store and never will be, which is not a store out of reach (B124).
        await showAlert({type: 'info', message: t('pro.noStoreInBuild')});
      } else {
        // The store did not say: nothing was changed, and that is not the same as "nothing found".
        await showAlert({type: 'error', message: t('pro.storeUnreachable')});
      }
    } finally {
      inFlight.current = false;
      setRestoring(false);
    }
  }, [billing, showAlert, t]);

  const manageSubscription = useCallback(async (): Promise<void> => {
    if (!(await billing.openManageSubscriptions())) {
      await showAlert({type: 'error', message: t('pro.manageFailed')});
    }
  }, [billing, showAlert, t]);

  return {restore, restoring, manageSubscription};
};
