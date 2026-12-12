import React, {useCallback, useMemo} from 'react';
import {ActivityIndicator, Linking, Platform, ScrollView, StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {SheetManager, type SheetProps} from 'react-native-actions-sheet';
import {PRIVACY_POLICY_URL, TERMS_URL} from '../../../constants/links';
import {formatDisplayDate} from '../../../platform/dateFormat';
import {appendErrorLog, logRejection} from '../../../platform/errorLog';
import type {EntitlementState, StoreProduct} from '../../../pro/schema';
import {SHIPPED_PRO_FEATURES, type ProFeature} from '../../../pro/features';
import {trialEndsAt, type UpgradeOffer} from '../../../pro/upgradeOffer';
import {CustomBottomSheet} from '../../../ui/molecules/CustomBottomSheet';
import {Icon} from '../../../ui/atoms/Icons';
import type {IconName} from '../../../ui/atoms/IconRegistry';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs, hitSlop} from '../../../ui/globalStyles';
import {useEntitlement} from '../../../ui/hooks/useEntitlement';
import {useProActions} from '../../../ui/hooks/useProActions';
import {useProStatus} from '../../../ui/hooks/useProStatus';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {PriceCard} from '../components/PriceCard';
import {useUpgrade} from '../hooks/useUpgrade';

/**
 * How each Pro feature is described on the sheet. Only the ones in
 * `SHIPPED_PRO_FEATURES` are drawn, so the sheet lists what this build does
 * and nothing it will do later.
 */
const HIGHLIGHTS = {
  accounts: {icon: 'landmark', key: 'pro.featureAccounts', more: 'pro.featureAccountsMore'},
  recurring: {icon: 'repeat', key: 'pro.featureRecurring', more: 'pro.featureRecurringMore'},
  incomeCategories: {icon: 'wallet', key: 'pro.featureIncome', more: 'pro.featureIncomeMore'},
  cloudBackup: {icon: 'shield-check', key: 'pro.featureBackup', more: 'pro.featureBackupMore'},
  monthStart: {icon: 'calendar', key: 'pro.featureMonthStart', more: 'pro.featureMonthStartMore'},
  trends: {icon: 'trending-up', key: 'pro.featureTrends', more: 'pro.featureTrendsMore'},
  reports: {icon: 'file-text', key: 'pro.featureReports', more: 'pro.featureReportsMore'},
} as const satisfies Partial<Record<ProFeature, {icon: IconName; key: string; more: string}>>;

type Described = keyof typeof HIGHLIGHTS;
// The keys of the literal above, in the order written there (the board's): exactly `Described`.
const HIGHLIGHT_ORDER = Object.keys(HIGHLIGHTS) as Described[];

/** States in which a subscription is running, so a second one is not offered. */
const SUBSCRIBED: readonly EntitlementState[] = ['trial', 'subscribed', 'grace'];

const openLink = (url: string): void => {
  Linking.openURL(url).catch((error: unknown) => appendErrorLog(error, false));
};

/**
 * The one place zero Pro is sold (3.0): what it adds, what stays free, and
 * each way to buy it with its price and terms in full before the button. The
 * prices are the store's own text. Opened only by a tap on the Settings row,
 * the what's-new screen or the ended notice; nothing opens it by itself.
 */
export const UpgradeSheet: React.FC<SheetProps<'upgrade-sheet'>> = ({sheetId}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const entitlement = useEntitlement();
  const close = useCallback(() => {
    void SheetManager.hide(sheetId);
  }, [sheetId]);
  const {state, buying, buy, retry} = useUpgrade(close);
  const {restore, restoring, manageSubscription} = useProActions();
  const android = Platform.OS === 'android';
  const busy = buying !== null || restoring;
  const ownsLifetime = entitlement.state === 'lifetime';
  const subscribed = SUBSCRIBED.includes(entitlement.state);
  // A payment is clearing: nothing more is sold until the store says how it ended.
  const clearing = entitlement.state === 'pending';
  // U1: an owner reads what they have first, not the sales lead.
  const owned = ownsLifetime || subscribed;
  // The second subscription has its own block further down; here the line says what is owned.
  const ownedEntitlement = useMemo(() => ({...entitlement, alsoSubscribed: false}), [entitlement]);
  const status = useProStatus(ownedEntitlement);
  // In the sheet's own order (board a-pro, PRO-1), not the order features were shipped in.
  const highlights = HIGHLIGHT_ORDER.filter(feature => SHIPPED_PRO_FEATURES.includes(feature)).map(
    feature => HIGHLIGHTS[feature],
  );

  const monthlyCard = (product: StoreProduct) => {
    const price = product.displayPrice;
    // The date is today's, each time the sheet is drawn.
    const firstCharge = trialEndsAt(product, Date.now());
    const trial = firstCharge !== null;
    const terms = trial
      ? t(android ? 'pro.trialLineAndroid' : 'pro.trialLineIos', {
          days: product.trialDays,
          price,
          date: formatDisplayDate(new Date(firstCharge), 'dayMonth'),
        })
      : t(android ? 'pro.renewLineAndroid' : 'pro.renewLineIos');
    return (
      <PriceCard
        key={product.id}
        title={t('pro.monthly')}
        price={t('pro.pricePerMonth', {price})}
        terms={terms}
        action={trial ? t('pro.startTrial') : t('pro.subscribe')}
        onPress={() => logRejection(buy(product))}
        busy={buying === product.id}
        disabled={busy}
      />
    );
  };

  const lifetimeCard = (product: StoreProduct, offer: UpgradeOffer) => (
    <PriceCard
      key={product.id}
      title={t('pro.lifetime')}
      price={t('pro.priceOnce', {price: product.displayPrice})}
      terms={t('pro.lifetimeLine')}
      note={offer.usualLifetimePrice ? t('pro.thanksNote', {price: offer.usualLifetimePrice}) : null}
      action={t('pro.buyLifetime')}
      onPress={() => logRejection(buy(product))}
      busy={buying === product.id}
      disabled={busy}
    />
  );

  const cards = (offer: UpgradeOffer) => {
    // A subscriber may still buy lifetime; a lifetime owner has nothing left to buy.
    const monthly = offer.monthly && !subscribed && !ownsLifetime ? monthlyCard(offer.monthly) : null;
    const lifetime = offer.lifetime && !ownsLifetime ? lifetimeCard(offer.lifetime, offer) : null;
    return offer.lifetimeFirst ? [lifetime, monthly] : [monthly, lifetime];
  };

  return (
    <CustomBottomSheet
      sheetId={sheetId}
      header={{title: t('pro.title'), showCloseButton: true, onClosePress: close}}
      gestureEnabled>
      {/* As drawn (canvas a-pro). */}
      <ScrollView contentContainerStyle={[gs.px16, gs.pt10, gs.pb10]} showsVerticalScrollIndicator={false}>
        {owned ? (
          <View style={[gs.rounded12, gs.p14, gs.gap8, {backgroundColor: colors.containerColor}]}>
            <PrimaryText token="barTitle" weight="semibold" accessibilityRole="header">
              {t('pro.youHave')}
            </PrimaryText>
            <PrimaryText token="meta" color={colors.secondaryText}>
              {status}
            </PrimaryText>
            {subscribed && !entitlement.alsoSubscribed ? (
              <PrimaryButton
                onPress={() => logRejection(manageSubscription())}
                colors={colors}
                buttonTitle={t(android ? 'pro.manageInPlay' : 'pro.manageInAppStore')}
                variant="outline"
              />
            ) : null}
          </View>
        ) : (
          <PrimaryText token="body" style={styles.lead}>
            {t('pro.leadShort')}
          </PrimaryText>
        )}

        <View>
          {highlights.length > 0 ? (
            <PrimaryText token="body" weight="semibold" accessibilityRole="header" style={styles.adds}>
              {t(owned ? 'pro.whatYouHave' : 'pro.adds')}
            </PrimaryText>
          ) : null}
          {/* P5-U1: each feature by its name; what it does is in its spoken label, not a second line. */}
          {highlights.map(({icon, key, more}) => (
            <View
              key={key}
              style={[gs.rowCenter, gs.gap12, styles.feature]}
              accessible
              accessibilityLabel={[t(key), t(more)].join('. ')}>
              <View style={[gs.size36, gs.center, gs.rounded10, {backgroundColor: colors.primaryBackground}]}>
                <Icon name={icon} size={18} color={colors.positive} />
              </View>
              <View style={gs.flex1}>
                <PrimaryText token="body" weight="medium">
                  {t(key)}
                </PrimaryText>
              </View>
            </View>
          ))}
          <PrimaryText token="meta" color={colors.secondaryText} style={styles.small}>
            {t('pro.staysFree')}
          </PrimaryText>
        </View>

        {entitlement.alsoSubscribed ? (
          <View style={[gs.rounded12, gs.p14, gs.gap8, styles.small, {backgroundColor: colors.containerColor}]}>
            <PrimaryText token="meta">{t('pro.alsoSubscribed')}</PrimaryText>
            <PrimaryButton
              onPress={() => logRejection(manageSubscription())}
              colors={colors}
              buttonTitle={t('pro.manage')}
              variant="outline"
            />
          </View>
        ) : null}

        {state.phase === 'loading' ? (
          <View
            style={[gs.center, gs.py12]}
            accessible
            accessibilityLabel={t('pro.loading')}
            accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.positive} />
          </View>
        ) : null}
        {state.phase === 'unavailable' ? (
          <PrimaryText token="meta" color={colors.secondaryText} style={styles.small}>
            {t('pro.unavailable')}
          </PrimaryText>
        ) : null}
        {state.phase === 'empty' ? (
          <View style={[gs.gap8, styles.small]}>
            <PrimaryText token="meta" color={colors.secondaryText}>
              {t('pro.noProducts')}
            </PrimaryText>
            <PrimaryButton
              onPress={() => logRejection(retry())}
              colors={colors}
              buttonTitle={t('pro.tryAgain')}
              variant="outline"
            />
          </View>
        ) : null}
        {clearing ? (
          <PrimaryText token="meta" style={styles.small}>
            {t('pro.pending')}
          </PrimaryText>
        ) : null}
        {state.phase === 'ready' && !clearing ? (
          <View style={[gs.row, gs.gap8, styles.small]}>{cards(state.offer)}</View>
        ) : null}

        {state.phase === 'unavailable' ? null : (
          <>
            <TouchableOpacity
              onPress={() => logRejection(restore())}
              disabled={busy}
              hitSlop={hitSlop}
              accessibilityRole="button"
              accessibilityState={{disabled: busy, busy: restoring}}
              style={[gs.center, styles.small]}>
              {restoring ? (
                <ActivityIndicator color={colors.positive} />
              ) : (
                <PrimaryText token="meta" weight="medium" style={gs.textCenter}>
                  {t('pro.restore')}
                </PrimaryText>
              )}
            </TouchableOpacity>
            <PrimaryText token="meta" color={colors.secondaryText} style={[gs.textCenter, styles.accountNote]}>
              {t('pro.accountNote')}
            </PrimaryText>
          </>
        )}

        {/* Not on the board: the store's rules want the terms and the privacy policy beside a purchase. */}
        {/* N189: each link is a 48 box of its own (meta text plus hitSlop came to about 46). */}
        <View style={[gs.rowCenter, gs.gap12, gs.center, styles.small]}>
          <TouchableOpacity onPress={() => openLink(TERMS_URL)} accessibilityRole="link" style={styles.link}>
            <PrimaryText token="meta" color={colors.secondaryText}>
              {t('pro.terms')}
            </PrimaryText>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => openLink(PRIVACY_POLICY_URL)} accessibilityRole="link" style={styles.link}>
            <PrimaryText token="meta" color={colors.secondaryText}>
              {t('pro.privacy')}
            </PrimaryText>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </CustomBottomSheet>
  );
};

// As drawn (canvas a-pro).
const styles = StyleSheet.create({
  lead: {lineHeight: 20},
  adds: {marginTop: 14, marginBottom: 4, lineHeight: 20},
  feature: {minHeight: 48},
  small: {marginTop: 10},
  link: {minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center'},
  accountNote: {marginTop: 6, lineHeight: 15},
});
