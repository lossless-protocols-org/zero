import React from 'react';
import {Pressable, StyleSheet, type Insets} from 'react-native';
import {Icon} from './Icons';
import type {IconName} from './IconRegistry';
import {PrimaryText} from './PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {RADIUS, SPACE} from '../globalStyles';

/** Drawn 36 high; the slop takes the target to 48. */
const MIN_HEIGHT = 36;
/**
 * Up and down only: pills sit side by side with a small gap, and a side slop
 * would overlap the next pill's target (D4). The row that holds pills leaves
 * this room above and below, or the parent clips it.
 */
const PILL_SLOP: Insets = {top: 6, bottom: 6};

interface PillProps {
  label: string;
  onPress: () => void;
  /** A 14 glyph before the label. */
  icon?: IconName;
  /** primary: the screen's main action, an ink fill; quiet: the others, the control fill. */
  tone: 'primary' | 'quiet';
  testID?: string;
}

/**
 * A short action under a figure or a row (design audit 2026-12, A3): Check
 * balance, Move, Settle up; Skip and Pay in Coming up. At least 36 drawn and
 * 48 to the touch, and it grows with the text: no fixed height.
 */
export const Pill: React.FC<PillProps> = ({label, onPress, icon, tone, testID}) => {
  const colors = useThemeColors();
  const primary = tone === 'primary';
  const ink = primary ? colors.onInk : colors.primaryText;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={PILL_SLOP}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({pressed}) => [
        styles.pill,
        {backgroundColor: primary ? colors.primaryText : colors.controlFill},
        pressed ? styles.pressed : undefined,
      ]}>
      {icon ? <Icon name={icon} size={14} color={ink} /> : null}
      <PrimaryText token="meta" weight="semibold" color={ink}>
        {label}
      </PrimaryText>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.sm,
    minHeight: MIN_HEIGHT,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    borderRadius: RADIUS.md,
  },
  pressed: {opacity: 0.7},
});
