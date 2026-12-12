import {useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {formatDisplayDate} from '../../platform/dateFormat';
import type {Entitlement} from '../../pro/schema';

/**
 * Where the purchase stands, in one line: the Settings Pro row's subtitle and
 * the owned block of the upgrade sheet (U1) say the same words.
 */
export const useProStatus = (entitlement: Entitlement): string => {
  const {t} = useTranslation();
  return useMemo((): string => {
    const {state, alsoSubscribed, willRenew, expiresAtMs} = entitlement;
    if (alsoSubscribed) {
      return t('pro.alsoSubscribed');
    }
    // Only the App Store reports an end date; where it does, a cancelled subscription says when it stops.
    if ((state === 'trial' || state === 'subscribed') && willRenew === false && expiresAtMs !== null) {
      return t('pro.endsOn', {date: formatDisplayDate(new Date(expiresAtMs), 'date')});
    }
    switch (state) {
      case 'lifetime':
        return t('pro.statusLifetime');
      case 'trial':
        return t('pro.statusTrial');
      case 'subscribed':
        return t('pro.statusSubscribed');
      case 'grace':
        return t('pro.statusGrace');
      case 'pending':
        return t('pro.statusPending');
      case 'onHold':
        return t('pro.statusOnHold');
      case 'expired':
        return t('pro.statusExpired');
      case 'revoked':
        return t('pro.statusRevoked');
      case 'none':
        return t('pro.rowSubtitle');
    }
  }, [entitlement, t]);
};
