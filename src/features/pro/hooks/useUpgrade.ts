import {useCallback, useEffect, useRef, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {nativeBilling, type Billing} from '../../../pro/billing';
import {isPro} from '../../../pro/entitlement';
import {getStoreStatus, refreshEntitlement, restoreEntitlement} from '../../../pro/entitlementStore';
import type {StoreProduct} from '../../../pro/schema';
import {upgradeOffer, UPGRADE_PRODUCT_IDS, type UpgradeOffer} from '../../../pro/upgradeOffer';
import {useDialog} from '../../../ui/context/DialogContext';

/**
 * What the store has to offer, or why there is nothing to show:
 * - `unavailable`: this build has no store (the GitHub build), or cannot sell yet;
 * - `empty`: the store was asked and returned no product (offline, a store error).
 */
export type UpgradeState =
  {phase: 'loading'} | {phase: 'unavailable'} | {phase: 'empty'} | {phase: 'ready'; offer: UpgradeOffer};

/**
 * The upgrade sheet's dealings with the store: what is on offer, and buying
 * it. Every outcome is said in words, and Pro is announced only once the
 * entitlement says so: a payment still clearing is called exactly that.
 * `closeSheet` closes the sheet, resolving once it is gone. Every outcome but
 * a cancel closes it first and is said after (G-08): on iOS the app's dialog
 * cannot be presented over the sheet's own Modal; it was refused, and after
 * Close the app took no more taps.
 */
export const useUpgrade = (closeSheet: () => Promise<void>, billing: Billing = nativeBilling) => {
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const [state, setState] = useState<UpgradeState>({phase: 'loading'});
  const [buying, setBuying] = useState<string | null>(null);
  const mounted = useRef(true);

  const load = useCallback(async (): Promise<void> => {
    setState({phase: 'loading'});
    const next = await (async (): Promise<UpgradeState> => {
      if (!(await billing.isAvailable())) {
        return {phase: 'unavailable'};
      }
      // The same two plans for everyone: nothing about the buyer or the install is asked.
      const offer = upgradeOffer(await billing.getProducts(UPGRADE_PRODUCT_IDS));
      return offer.yearly || offer.monthly ? {phase: 'ready', offer} : {phase: 'empty'};
    })();
    if (mounted.current) {
      setState(next);
    }
  }, [billing]);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  // Set before the first await, so a second tap cannot start a second purchase in the same frame.
  const inFlight = useRef(false);

  const buy = useCallback(
    async (product: StoreProduct): Promise<void> => {
      if (inFlight.current) {
        return;
      }
      inFlight.current = true;
      setBuying(product.id);
      try {
        const outcome = await billing.purchase(product.id, product.offerToken);
        if (outcome === 'cancelled') {
          return;
        }
        // "Already owned" is a purchase this phone has not heard of yet: ask the store to restore it.
        const entitlement =
          outcome === 'alreadyOwned' ? await restoreEntitlement(billing) : await refreshEntitlement(billing);
        const storeAnswered = getStoreStatus().lastAnswer?.kind === 'known';
        // The sheet has gone while the purchase was open (closed, or Play never said how its own
        // sheet ended and the request was closed later as "failed"). The store was still asked
        // above, so a payment that did go through turns Pro on and is announced; one that did
        // not says nothing, because nobody is waiting for it, and there is no sheet left to close.
        const gone = !mounted.current;
        if (gone && (outcome === 'unavailable' || outcome === 'failed')) {
          return;
        }
        // G-08: one window at a time. The sheet is closed, and gone, before a word is said.
        if (!gone) {
          await closeSheet();
        }
        if (outcome === 'unavailable') {
          await showAlert({type: 'error', message: t('pro.purchaseUnavailable')});
        } else if (outcome === 'failed') {
          await showAlert({type: 'error', message: t('pro.purchaseFailed')});
        } else if (outcome === 'pending' || entitlement.state === 'pending') {
          // Paid for and not cleared. Said first: where the entitlement already reads Pro (another
          // subscription still held), this payment must still be heard as not gone through yet.
          await showAlert({type: 'info', message: t('pro.pending')});
        } else if (isPro(entitlement.state)) {
          await showAlert({type: 'success', message: t('pro.purchased')});
        } else if (outcome === 'alreadyOwned') {
          // The store says owned and the restore does not show it: say which of the two happened.
          await showAlert(
            storeAnswered
              ? {type: 'info', message: t('pro.nothingToRestore')}
              : {type: 'error', message: t('pro.storeUnreachable')},
          );
        } else {
          // "Purchased", and the store's own answer has not caught up with it yet.
          await showAlert({type: 'info', message: t('pro.pending')});
        }
      } finally {
        inFlight.current = false;
        if (mounted.current) {
          setBuying(null);
        }
      }
    },
    [billing, closeSheet, showAlert, t],
  );

  return {state, buying, buy, retry: load};
};
