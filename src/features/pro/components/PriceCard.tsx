import React from 'react';
import {ActivityIndicator, StyleSheet, TouchableOpacity, View} from 'react-native';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs} from '../../../ui/globalStyles';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';

interface PriceCardProps {
  title: string;
  /** The store's own price text inside its sentence ("₹99.00 a month"). */
  price: string;
  /** What is charged, when, and how it ends: shown before the button, never behind a tap. */
  terms: string;
  note?: string | null;
  action: string;
  onPress: () => void;
  busy: boolean;
  disabled: boolean;
}

/**
 * One way to buy zero Pro, as drawn (canvas a-pro): its name, the store's
 * price, its terms in full, and the button. Two sit side by side.
 */
export const PriceCard: React.FC<PriceCardProps> = ({title, price, terms, note, action, onPress, busy, disabled}) => {
  const colors = useThemeColors();
  const off = disabled || busy;
  return (
    <View style={[gs.flex1, gs.rounded12, styles.card, {backgroundColor: colors.primaryBackground}]}>
      <PrimaryText token="body" weight="semibold" accessibilityRole="header">
        {title}
      </PrimaryText>
      <PrimaryText token="meta" variant="number" style={styles.price}>
        {price}
      </PrimaryText>
      <PrimaryText token="meta" color={colors.secondaryText} style={styles.terms}>
        {terms}
      </PrimaryText>
      {note ? (
        <PrimaryText token="meta" color={colors.positive} style={styles.note}>
          {note}
        </PrimaryText>
      ) : null}
      <TouchableOpacity
        onPress={onPress}
        disabled={off}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={action}
        accessibilityState={{disabled: off, busy}}
        // 36 dp as drawn; the slop brings the touch target to 44.
        hitSlop={PILL_SLOP}
        style={[
          gs.rounded12,
          gs.center,
          styles.pill,
          {backgroundColor: disabled && !busy ? colors.disabledFill : colors.primaryText},
        ]}>
        {busy ? (
          <ActivityIndicator color={colors.onInk} />
        ) : (
          <PrimaryText token="meta" weight="semibold" color={colors.onInk}>
            {action}
          </PrimaryText>
        )}
      </TouchableOpacity>
    </View>
  );
};

const PILL_SLOP = {top: 4, bottom: 4, left: 0, right: 0};

const styles = StyleSheet.create({
  card: {padding: 12},
  price: {marginTop: 4},
  terms: {marginTop: 2, minHeight: 30, lineHeight: 15},
  note: {marginTop: 2, lineHeight: 15},
  pill: {height: 36, marginTop: 8},
});
