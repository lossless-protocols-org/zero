import React, {memo} from 'react';
import {ActivityIndicator, Platform, Pressable, StyleSheet} from 'react-native';
import {Icon} from './Icons';
import type {IconName} from './IconRegistry';
import {useThemeColors} from '../hooks/useThemeColors';
import {RADIUS} from '../globalStyles';

/** The box is the target: 48 dp (Android) / past 44 pt (iOS), so no hitSlop. */
const BOX = 48;
const GLYPH = 24;

interface IconButtonProps {
  /** The 24 glyph. */
  icon: IconName;
  onPress: () => void;
  /** Required: an icon alone reads as nothing to a screen reader. */
  accessibilityLabel: string;
  /** What pressing it does, or the text it stands for (a collapsed hint), when the label alone is not enough. */
  accessibilityHint?: string;
  /** The glyph's colour; ink (`primaryText`) by default. */
  color?: string;
  /** Says so to a screen reader, dims, and never fires. */
  disabled?: boolean;
  /** Working: a spinner replaces the glyph; says busy, and never fires. */
  busy?: boolean;
  testID?: string;
}

/**
 * A bare icon that does something (design audit 2026-12, D-A; B5 build spec
 * §4): the settings gear, share, back, a sheet's close, a period's chevrons.
 * One 48 × 48 box with a centred 24 glyph, a borderless ripple on Android and
 * a dim on iOS while pressed.
 */
export const IconButton: React.FC<IconButtonProps> = memo(
  ({icon, onPress, accessibilityLabel, accessibilityHint, color, disabled = false, busy = false, testID}) => {
    const colors = useThemeColors();
    const ink = color ?? colors.primaryText;
    const inert = disabled || busy;
    return (
      <Pressable
        onPress={onPress}
        disabled={inert}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={{disabled: inert, busy}}
        android_ripple={{color: colors.controlFill, borderless: true, radius: BOX / 2}}
        testID={testID}
        style={({pressed}) => [
          styles.box,
          inert && !busy ? styles.disabled : undefined,
          pressed && Platform.OS === 'ios' ? styles.pressed : undefined,
        ]}>
        {busy ? (
          <ActivityIndicator testID="icon-button-busy" size="small" color={ink} />
        ) : (
          <Icon name={icon} size={GLYPH} color={ink} />
        )}
      </Pressable>
    );
  },
);

const styles = StyleSheet.create({
  box: {width: BOX, height: BOX, borderRadius: RADIUS.full, alignItems: 'center', justifyContent: 'center'},
  disabled: {opacity: 0.38},
  pressed: {opacity: 0.6},
});
