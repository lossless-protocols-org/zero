import React from 'react';
import {ActivityIndicator, StyleSheet, TouchableOpacity, View} from 'react-native';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs} from '../../../ui/globalStyles';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';

interface BuyBarProps {
  /** The chosen plan's name: the button's spoken name ends with it. */
  plan: string;
  /** What is charged, when, and how it ends, for the chosen plan: shown above the button, never behind a tap. */
  terms: string;
  action: string;
  onPress: () => void;
  busy: boolean;
  disabled: boolean;
}

/**
 * The upgrade sheet's one buy button (owner 2026-12-14), full width, with the
 * chosen plan's terms in full right above it.
 */
export const BuyBar: React.FC<BuyBarProps> = ({plan, terms, action, onPress, busy, disabled}) => {
  const colors = useThemeColors();
  const off = disabled || busy;
  return (
    <View style={gs.gap8}>
      <PrimaryText token="meta" color={colors.secondaryText} style={[gs.textCenter, styles.terms]}>
        {terms}
      </PrimaryText>
      <TouchableOpacity
        onPress={onPress}
        disabled={off}
        activeOpacity={0.7}
        accessibilityRole="button"
        // Label in name (WCAG 2.5.3): the words on the button, then the plan it buys.
        accessibilityLabel={`${action}, ${plan}`}
        accessibilityState={{disabled: off, busy}}
        style={[
          gs.rounded12,
          gs.center,
          styles.button,
          {backgroundColor: disabled && !busy ? colors.disabledFill : colors.primaryText},
        ]}>
        {busy ? (
          <ActivityIndicator color={colors.onInk} />
        ) : (
          <PrimaryText
            token="body"
            weight="semibold"
            color={disabled ? colors.onDisabled : colors.onInk}
            style={gs.textCenter}>
            {action}
          </PrimaryText>
        )}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  terms: {lineHeight: 16},
  // A least height, never a fixed one: the label grows with the text size (N-76).
  button: {minHeight: 52, paddingVertical: 12, paddingHorizontal: 16},
});
