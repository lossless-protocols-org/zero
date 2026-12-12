import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {useLargeText} from '../hooks/useLargeText';
import {RADIUS, SPACE} from '../globalStyles';

/** One half of the bar: its word, its figure, how far it reaches on the scale, and where it opens. */
export interface BarHalf {
  label: string;
  /** The formatted figure, as the screen it opens prints it. */
  amount: string;
  /** The figure in units; below zero it draws nothing. */
  units: number;
  /** What a screen reader says ("Held, ₹13,600"). */
  spoken: string;
  onPress: () => void;
}

const Half: React.FC<{half: BarHalf; end: boolean; color: string}> = ({half, end, color}) => {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={half.onPress}
      accessibilityRole="button"
      accessibilityLabel={half.spoken}
      style={({pressed}) => [styles.half, end ? styles.endHalf : undefined, pressed ? styles.pressed : undefined]}>
      <PrimaryText token="meta" color={colors.secondaryText}>
        {half.label}
      </PrimaryText>
      <PrimaryText token="meta" weight="semibold" variant="number" color={color}>
        {half.amount}
      </PrimaryText>
    </Pressable>
  );
};

/**
 * Held against Owed on one scale, in one row, with the figures beside it
 * (design audit 2026-12, P5-J2, ruling D-H). Each half opens where its
 * figure is explained: Held → Net worth, Owed → Debts. The figures are Net
 * worth's (domain/positions heldAndOwedOf), so the bar never disagrees with
 * it. A half below zero draws no length; its figure still says it.
 */
export const HeldOwedBar: React.FC<{held: BarHalf; owed: BarHalf; testID?: string}> = ({held, owed, testID}) => {
  const colors = useThemeColors();
  const stacked = useLargeText();
  const heldLength = Math.max(held.units, 0);
  const owedLength = Math.max(owed.units, 0);
  const scale = heldLength + owedLength;
  // Shares of one scale; with nothing on it, the track stays empty.
  const share = (length: number) => (scale > 0 ? length / scale : 0);
  return (
    <View testID={testID} style={styles.frame}>
      <View style={[styles.track, {backgroundColor: colors.iconContainer}]}>
        <View
          testID={testID ? `${testID}-held` : undefined}
          style={[{flex: share(heldLength)}, {backgroundColor: colors.primaryText}]}
        />
        <View
          testID={testID ? `${testID}-owed` : undefined}
          style={[{flex: share(owedLength)}, {backgroundColor: colors.owed}]}
        />
      </View>
      <View style={stacked ? undefined : styles.halves}>
        <Half half={held} end={false} color={colors.primaryText} />
        <Half half={owed} end={!stacked} color={owed.units > 0 ? colors.owed : colors.primaryText} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {marginBottom: SPACE.md},
  track: {flexDirection: 'row', height: 8, borderRadius: RADIUS.full, overflow: 'hidden'},
  halves: {flexDirection: 'row', justifyContent: 'space-between', gap: SPACE.sm},
  // M2: each half is a 48 target.
  half: {minHeight: 48, justifyContent: 'center'},
  endHalf: {alignItems: 'flex-end'},
  pressed: {opacity: 0.6},
});
