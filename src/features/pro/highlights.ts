import {SHIPPED_PRO_FEATURES, type ProFeature} from '../../pro/features';
import type {IconName} from '../../ui/atoms/IconRegistry';

/**
 * How each Pro feature is described where Pro is shown (the upgrade sheet, the What's new
 * screen). Only the ones in `SHIPPED_PRO_FEATURES` are drawn, so both list what this build does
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

/** The shipped features, in the board's order, each with its icon, its name and what it does. */
export const shippedHighlights = () =>
  HIGHLIGHT_ORDER.filter(feature => SHIPPED_PRO_FEATURES.includes(feature)).map(feature => HIGHLIGHTS[feature]);
