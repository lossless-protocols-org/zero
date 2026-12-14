import {useMemo} from 'react';
import {Platform} from 'react-native';
import {useTranslation} from 'react-i18next';
import {formatDisplayDate} from '../../platform/dateFormat';
import {productPeriod} from '../../pro/products';
import type {Entitlement} from '../../pro/schema';

/**
 * The words for a purchase Google Play no longer returns (B-02): "not found on this Google
 * account", pointing at Restore purchases. Play's client has no refunded state; a refund shows
 * only as an absence, and so do a restored phone, cleared Play Store data and another Google
 * account, so "Refunded" would be a guess there. Only the App Store reports a refund itself.
 */
const STATUS_NOT_FOUND = 'pro.statusNotFound';

/**
 * Where the purchase stands, in one line: the Settings Pro row's subtitle and
 * the owned block of the upgrade sheet (U1) say the same words.
 */
export const useProStatus = (entitlement: Entitlement): string => {
  const {t} = useTranslation();
  return useMemo((): string => {
    const {state, productId, willRenew, expiresAtMs} = entitlement;
    // Only the App Store reports an end date; where it does, a cancelled subscription says when it stops.
    if ((state === 'trial' || state === 'subscribed') && willRenew === false && expiresAtMs !== null) {
      return t('pro.endsOn', {date: formatDisplayDate(new Date(expiresAtMs), 'date')});
    }
    // Google Play gives no end date (B-06): a cancelled subscription says it will not renew, not "Active".
    if ((state === 'trial' || state === 'subscribed') && willRenew === false) {
      return t('pro.statusWillNotRenew');
    }
    switch (state) {
      case 'trial':
        return t('pro.statusTrial');
      case 'subscribed':
        // Named by the plan paid for; a product id zero does not know reads as the monthly words.
        return t(
          productId !== null && productPeriod(productId) === 'year'
            ? 'pro.statusSubscribedYearly'
            : 'pro.statusSubscribed',
        );
      case 'grace':
        return t('pro.statusGrace');
      case 'pending':
        return t('pro.statusPending');
      case 'onHold':
        // Play suspends a paused subscription and one past a failed payment alike (B-06).
        return Platform.OS === 'android' ? t('pro.statusOnHoldPlay') : t('pro.statusOnHold');
      case 'expired':
        return t('pro.statusExpired');
      case 'revoked':
        return Platform.OS === 'android' ? t(STATUS_NOT_FOUND) : t('pro.statusRevoked');
      case 'none':
        return t('pro.rowSubtitle');
    }
  }, [entitlement, t]);
};
