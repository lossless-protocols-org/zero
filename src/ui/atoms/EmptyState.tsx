import {StyleSheet, View, ViewStyle} from 'react-native';
import React from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from './PrimaryText';
import {PrimaryButton} from './PrimaryButton';
import type {ThemeColors} from '../hooks/useThemeColors';
import {Icon} from './Icons';
import {SPACE} from '../globalStyles';
import {IconName} from './IconRegistry';

/** AllClear: nothing went wrong (Diagnostics with no errors, BK5); it always brings its own sentence. */
type EmptyStateType = 'Transactions' | 'Insights' | 'Debts' | 'Categories' | 'Recurring' | 'Accounts' | 'AllClear';

interface EmptyStateProps {
  colors: ThemeColors;
  type: EmptyStateType;
  style?: ViewStyle;
  /** The one sentence; the type's own when left out. */
  message?: string;
  /** The one thing to do from here ("Add account"). */
  action?: {label: string; onPress: () => void};
}

const iconMap: Record<EmptyStateType, IconName> = {
  // F94: not 'receipt', whose glyph carries a dollar sign.
  Transactions: 'notebook',
  Insights: 'bar-chart-3',
  Debts: 'hand-coins',
  Categories: 'shapes',
  Recurring: 'repeat',
  Accounts: 'wallet',
  AllClear: 'shield-check',
};

const messageKeyMap: Record<
  Exclude<EmptyStateType, 'Recurring' | 'Accounts' | 'AllClear'>,
  'emptyState.transactions' | 'emptyState.insights' | 'emptyState.debts' | 'emptyState.categories'
> = {
  Transactions: 'emptyState.transactions',
  Insights: 'emptyState.insights',
  Debts: 'emptyState.debts',
  Categories: 'emptyState.categories',
};

/**
 * The one empty state (design audit 2026-12, P4-C7; B5): a 32 glyph, one
 * `body` sentence and, when there is one, the action that fills it. It sits
 * a fixed 32 under what is above it (it was 30% of the screen down).
 */
export const EmptyState: React.FC<EmptyStateProps> = React.memo(({colors, type, style, message, action}) => {
  const {t} = useTranslation();
  const displayMessage =
    message ?? (type === 'Recurring' || type === 'Accounts' || type === 'AllClear' ? '' : t(messageKeyMap[type]));

  return (
    <View testID="empty-state" style={[styles.box, style]}>
      <View
        testID="empty-state-glyph"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={styles.glyph}>
        <Icon name={iconMap[type]} size={32} color={colors.secondaryText} />
      </View>
      <PrimaryText token="body" color={colors.secondaryText} style={styles.sentence}>
        {displayMessage}
      </PrimaryText>
      {action ? (
        <View style={styles.action}>
          <PrimaryButton onPress={action.onPress} colors={colors} buttonTitle={action.label} fullWidth={false} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  box: {alignItems: 'center', marginTop: SPACE.xxl, paddingHorizontal: SPACE.xl},
  glyph: {width: 32, height: 32, alignItems: 'center', justifyContent: 'center'},
  sentence: {marginTop: SPACE.md, textAlign: 'center'},
  action: {marginTop: SPACE.lg},
});
