import React, {useCallback, useState} from 'react';
import {ActivityIndicator, Linking, Platform, StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {ScrollView, SheetManager, type SheetProps} from 'react-native-actions-sheet';
import {PRIVACY_POLICY_URL, TERMS_URL} from '../../../constants/links';
import {shiftIsoDay} from '../../../domain/dates';
import {formatDisplayDate} from '../../../platform/dateFormat';
import {appendErrorLog, logRejection} from '../../../platform/errorLog';
import {getFirstSeenVersion} from '../../../platform/firstSeenVersion';
import {usedZeroBeforePro} from '../../../pro/appVersion';
import {nativeBilling} from '../../../pro/billing';
import {isLaunchPriceOn, launchPriceLastDay} from '../../../pro/launchPrice';
import {regularYearlyPrice} from '../../../pro/regularPrice';
import type {EntitlementState, StoreProduct} from '../../../pro/schema';
import {SHIPPED_PRO_FEATURES, type ProFeature} from '../../../pro/features';
import {trialEndsAt, type UpgradeOffer} from '../../../pro/upgradeOffer';
import {CustomBottomSheet} from '../../../ui/molecules/CustomBottomSheet';
import {Icon} from '../../../ui/atoms/Icons';
import type {IconName} from '../../../ui/atoms/IconRegistry';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs} from '../../../ui/globalStyles';
import {useEntitlement} from '../../../ui/hooks/useEntitlement';
import {useLargeText} from '../../../ui/hooks/useLargeText';
import {useProActions} from '../../../ui/hooks/useProActions';
import {useProStatus} from '../../../ui/hooks/useProStatus';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {BuyBar} from '../components/BuyBar';
import {PlanOption} from '../components/PlanOption';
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

/** States in which a subscription is running: its owner is told so, and no second plan is offered. */
const SUBSCRIBED: readonly EntitlementState[] = ['trial', 'subscribed', 'grace'];

const openLink = (url: string): void => {
  Linking.openURL(url).catch((error: unknown) => appendErrorLog(error, false));
};

/**
 * The one place zero Pro is sold (3.0): what it adds, that what is free stays
 * free, the plans as one choice, and one button that buys the chosen plan with
 * its terms in full right above it (owner 2026-12-14). The prices are the
 * store's own text. Opened only by a tap on the Settings row,
 * the what's-new screen or the ended notice; nothing opens it by itself.
 */
export const UpgradeSheet: React.FC<SheetProps<'upgrade-sheet'>> = ({sheetId}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const entitlement = useEntitlement();
  // Resolves once the sheet's Modal is gone. Whatever the sheet has to say is said after it (G-08): on
  // iOS the app's dialog cannot be presented over this Modal, and the app froze after Close.
  const closeSheet = useCallback(async (): Promise<void> => {
    await SheetManager.hide(sheetId);
  }, [sheetId]);
  const close = useCallback(() => logRejection(closeSheet()), [closeSheet]);
  const {state, buying, buy, retry} = useUpgrade(closeSheet);
  const {restore, restoring, manageSubscription} = useProActions(nativeBilling, closeSheet);
  const android = Platform.OS === 'android';
  const busy = buying !== null || restoring;
  // U1: a subscriber reads what they have first, not the sales lead, and is sold no second plan.
  const owned = SUBSCRIBED.includes(entitlement.state);
  // A paused plan, or one whose payment failed: Pro is off, and the way back is the store's own page.
  // Selling here would sell a second plan beside the one they hold (Moto walk 2026-12-22).
  const onHold = entitlement.state === 'onHold';
  // A payment is clearing: nothing more is sold until the store says how it ended.
  const clearing = entitlement.state === 'pending';
  const status = useProStatus(entitlement);
  // In the sheet's own order (board a-pro, PRO-1), not the order features were shipped in.
  const highlights = HIGHLIGHT_ORDER.filter(feature => SHIPPED_PRO_FEATURES.includes(feature)).map(
    feature => HIGHLIGHTS[feature],
  );

  // Yearly is chosen first (pricing change 2026-12-13); a plan the store did not return cannot be chosen.
  const [chosen, setChosen] = useState<'yearly' | 'monthly'>('yearly');
  const largeText = useLargeText();

  /** The chosen plan's terms: what is charged, when, and how it ends. The price is the store's own text. */
  const termsOf = (product: StoreProduct, yearly: boolean): string => {
    const price = product.displayPrice;
    // The date is today's, each time the sheet is drawn.
    const firstCharge = trialEndsAt(product, Date.now());
    const trialKey = yearly
      ? android
        ? 'pro.trialLineYearlyAndroid'
        : 'pro.trialLineYearlyIos'
      : android
        ? 'pro.trialLineAndroid'
        : 'pro.trialLineIos';
    const renewKey = yearly
      ? android
        ? 'pro.renewLineYearlyAndroid'
        : 'pro.renewLineYearlyIos'
      : android
        ? 'pro.renewLineAndroid'
        : 'pro.renewLineIos';
    return firstCharge !== null
      ? t(trialKey, {days: product.trialDays, price, date: formatDisplayDate(new Date(firstCharge), 'dayMonth')})
      : t(renewKey);
  };

  // The launch price says when it ends (store rules): the last day as a local day ("31 Jan 2027"
  // everywhere), never the end instant formatted in this zone. Where the store charges this buyer
  // exactly the planned launch figure for the currency, zero names the regular yearly price and the
  // day it starts (pricing round 3, ruling 2); any other price in the same currency gets only the
  // last day. The launch price is the store's own text. No percentage, no per-month figure, no strike-through.
  const launchNote = (product: StoreProduct): string | null => {
    const lastDay = launchPriceLastDay();
    if (lastDay === null || !isLaunchPriceOn(Date.now())) {
      return null;
    }
    const date = formatDisplayDate(lastDay, 'date');
    const regular = regularYearlyPrice(product);
    return regular === null
      ? t('pro.launchPriceNote', {date})
      : t('pro.launchPriceNoteRegular', {
          date,
          nextDay: formatDisplayDate(shiftIsoDay(lastDay, 1), 'date'),
          regular,
          price: product.displayPrice,
        });
  };

  // Ruling 4: people who used zero before 3.0 also read a thank-you line, while the launch price runs.
  const thanks = (offer: UpgradeOffer): boolean =>
    offer.yearly !== null && isLaunchPriceOn(Date.now()) && usedZeroBeforePro(getFirstSeenVersion());

  // What is on sale now, and the plan the button buys: the chosen one, or the only one the store returned.
  const offer = state.phase === 'ready' && !clearing && !owned && !onHold ? state.offer : null;
  const pick = offer
    ? chosen === 'monthly' && offer.monthly
      ? {product: offer.monthly, yearly: false}
      : offer.yearly
        ? {product: offer.yearly, yearly: true}
        : offer.monthly
          ? {product: offer.monthly, yearly: false}
          : null
    : null;

  // Yearly first, then monthly, in every currency (pricing change 2026-12-13).
  const options = (sale: UpgradeOffer) =>
    (
      [
        [sale.yearly, true],
        [sale.monthly, false],
      ] as const
    ).map(([product, yearly]) =>
      product ? (
        <PlanOption
          key={product.id}
          title={t(yearly ? 'pro.yearly' : 'pro.monthly')}
          price={t(yearly ? 'pro.pricePerYear' : 'pro.pricePerMonth', {price: product.displayPrice})}
          note={yearly ? launchNote(product) : null}
          selected={pick?.product.id === product.id}
          onSelect={() => setChosen(yearly ? 'yearly' : 'monthly')}
          disabled={busy}
        />
      ) : null,
    );

  // The button, the chosen plan's terms, Restore and the store's links. Pinned under the body, so the
  // button is on screen without a scroll; at large text it would take the sheet, so it scrolls instead.
  const footer = (
    <View
      testID="upgrade-buy-bar"
      style={largeText ? styles.footerInline : [styles.footer, {borderColor: colors.divider}]}>
      {pick ? (
        <BuyBar
          plan={t(pick.yearly ? 'pro.yearly' : 'pro.monthly')}
          terms={termsOf(pick.product, pick.yearly)}
          action={trialEndsAt(pick.product, Date.now()) !== null ? t('pro.startTrial') : t('pro.subscribe')}
          onPress={() => logRejection(buy(pick.product))}
          busy={buying === pick.product.id}
          disabled={busy}
        />
      ) : null}
      {/* The store's rules want the terms and the privacy policy beside a purchase. N189: each a 48 box. */}
      <View style={[gs.row, gs.center, styles.links]}>
        {state.phase === 'unavailable' ? null : (
          <TouchableOpacity
            onPress={() => logRejection(restore())}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t('pro.restore')}
            accessibilityState={{disabled: busy, busy: restoring}}
            style={styles.link}>
            {restoring ? (
              <ActivityIndicator color={colors.positive} />
            ) : (
              <PrimaryText token="meta" weight="medium">
                {t('pro.restore')}
              </PrimaryText>
            )}
          </TouchableOpacity>
        )}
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
    </View>
  );

  return (
    <CustomBottomSheet
      sheetId={sheetId}
      header={{title: t('pro.title'), showCloseButton: true, onClosePress: close}}
      gestureEnabled>
      {/* The sheet's own ScrollView (CustomBottomSheet): React Native's lost every swipe to the sheet's
          drag. It gives way to the sheet's height; the footer under it stays on screen. */}
      <ScrollView
        testID="upgrade-body"
        style={gs.flexShrink}
        contentContainerStyle={[gs.px16, gs.pt10, gs.pb10]}
        showsVerticalScrollIndicator={false}>
        {owned || onHold ? (
          <View style={[gs.rounded12, gs.p14, gs.gap8, {backgroundColor: colors.containerColor}]}>
            <PrimaryText token="barTitle" weight="semibold" accessibilityRole="header">
              {t(onHold ? 'pro.onHoldTitle' : 'pro.youHave')}
            </PrimaryText>
            <PrimaryText token="meta" color={colors.secondaryText}>
              {status}
            </PrimaryText>
            <PrimaryButton
              onPress={() => logRejection(manageSubscription())}
              colors={colors}
              buttonTitle={t(android ? 'pro.manageInPlay' : 'pro.manageInAppStore')}
              variant="outline"
            />
          </View>
        ) : (
          <PrimaryText token="body" color={colors.secondaryText} style={styles.lead}>
            {t('pro.leadShort')}
          </PrimaryText>
        )}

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
            <Icon name={icon} size={18} color={colors.positive} />
            <PrimaryText token="body" style={gs.flex1}>
              {t(key)}
            </PrimaryText>
          </View>
        ))}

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
          <PrimaryText token="meta" color={colors.secondaryText} style={styles.section}>
            {t('pro.unavailable')}
          </PrimaryText>
        ) : null}
        {/* Not to someone who holds a plan: nothing is sold to them, so a store with no prices is no news (B122). */}
        {state.phase === 'empty' && !owned && !onHold ? (
          <View style={[gs.gap8, styles.section]}>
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
          <PrimaryText token="meta" style={styles.section}>
            {t('pro.pending')}
          </PrimaryText>
        ) : null}
        {offer ? (
          <View style={[gs.gap8, styles.section]} accessibilityRole="radiogroup">
            {thanks(offer) ? <PrimaryText token="meta">{t('pro.launchThanks')}</PrimaryText> : null}
            {options(offer)}
          </View>
        ) : null}
        {state.phase === 'unavailable' ? null : (
          <PrimaryText token="meta" color={colors.secondaryText} style={[gs.textCenter, styles.accountNote]}>
            {t('pro.accountNote')}
          </PrimaryText>
        )}
        {largeText ? footer : null}
      </ScrollView>
      {largeText ? null : footer}
    </CustomBottomSheet>
  );
};

const styles = StyleSheet.create({
  lead: {lineHeight: 20},
  adds: {marginTop: 14, marginBottom: 4, lineHeight: 20},
  // Not tap targets: rows as tight as the text allows, so both plans and the button fit on one
  // screen of a 6.1-inch phone (owner 2026-12-14, too much on the sheet).
  feature: {minHeight: 28},
  section: {marginTop: 12},
  accountNote: {marginTop: 12, lineHeight: 16},
  footer: {paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth},
  footerInline: {marginTop: 16},
  links: {flexWrap: 'wrap', columnGap: 8},
  link: {minHeight: 48, minWidth: 48, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center'},
});
