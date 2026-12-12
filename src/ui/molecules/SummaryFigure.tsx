import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {PrimaryText} from '../atoms/PrimaryText';
import {Amount} from '../atoms/Amount';
import {useThemeColors} from '../hooks/useThemeColors';
import {useLargeText} from '../hooks/useLargeText';
import {SPACE} from '../globalStyles';

interface SplitPart {
  /** "You owe", "Lent". */
  label: string;
  /** The formatted amount. */
  amount: string;
  /** The amount's own colour (what is owed, what is yours); ink by default. */
  color?: string;
}

interface SummaryFigureProps {
  /** The set and the day (thesis S2): "Held today, 4 Dec", "Spent in December". meta 13, quiet; wraps and is not capped. */
  label: string;
  /** The formatted figure: hero 32 bold on its own line, left-aligned, through Amount (capped at 1.6, never cut). */
  figure?: string;
  /** The figure's tone: pass `toneOf(value, colors)` (X20), so zero stays the ink. */
  figureColor?: string;
  /** One sentence under the figure (≤ 10 words): meta 13, quiet, a PrimaryText and never an Amount (P4-C10). */
  companion?: string;
  /** Two parts side by side (meta, the amounts semibold); stacked at large text (M1). */
  split?: {start: SplitPart; end: SplitPart};
  /** The whole block opens its detail screen. */
  onPress?: () => void;
  /** What a screen reader says; label, figure, companion and split joined by default. */
  accessibilityLabel?: string;
  /** One slot under it (Account's pills, Home's meter), outside the spoken element so it stays reachable. */
  children?: React.ReactNode;
  testID?: string;
}

const SplitHalf: React.FC<{part: SplitPart; end: boolean}> = ({part, end}) => {
  const colors = useThemeColors();
  return (
    <View style={end ? styles.endHalf : undefined}>
      <PrimaryText token="meta" color={colors.secondaryText}>
        {part.label}
      </PrimaryText>
      <PrimaryText token="meta" weight="semibold" variant="number" color={part.color}>
        {part.amount}
      </PrimaryText>
    </View>
  );
};

/**
 * The one figure a screen is about (design audit 2026-12, D-A; B5 build spec
 * §2; P5-T2, D19, P4-H9, N5): Home's spent, Money's held, Debts' owed, an
 * account's balance, Net worth, Coming up's still to pay, Reports' month.
 * It replaced seven hero blocks at five sizes (14 to 24) in cards of their
 * own. No card: 8 above and 16 below. The figure always has its own line, so
 * large text never squeezes it beside the label (H1).
 */
export const SummaryFigure: React.FC<SummaryFigureProps> = ({
  label,
  figure,
  figureColor,
  companion,
  split,
  onPress,
  accessibilityLabel,
  children,
  testID,
}) => {
  const colors = useThemeColors();
  // The M1/H1 rule, as every row keeps it: from 1.3× the two halves stack.
  const stacked = useLargeText();
  const spoken =
    accessibilityLabel ??
    [label, figure, companion, split?.start.label, split?.start.amount, split?.end.label, split?.end.amount]
      .filter(Boolean)
      .join(', ');

  const content = (
    <>
      <PrimaryText token="meta" color={colors.secondaryText}>
        {label}
      </PrimaryText>
      {figure ? (
        <Amount token="hero" color={figureColor}>
          {figure}
        </Amount>
      ) : null}
      {companion ? (
        <PrimaryText token="meta" color={colors.secondaryText} style={styles.companion}>
          {companion}
        </PrimaryText>
      ) : null}
      {split ? (
        <View testID="summary-figure-split" style={stacked ? styles.splitStacked : styles.splitRow}>
          <SplitHalf part={split.start} end={false} />
          <SplitHalf part={split.end} end={!stacked} />
        </View>
      ) : null}
    </>
  );

  return (
    <View testID={testID} style={styles.frame}>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          style={({pressed}) => (pressed ? styles.pressed : undefined)}>
          {content}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={spoken}>
          {content}
        </View>
      )}
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {marginTop: SPACE.sm, marginBottom: SPACE.lg},
  companion: {marginTop: SPACE.xs},
  splitRow: {flexDirection: 'row', justifyContent: 'space-between', gap: SPACE.sm, marginTop: SPACE.sm},
  splitStacked: {gap: SPACE.xs, marginTop: SPACE.sm},
  endHalf: {alignItems: 'flex-end'},
  pressed: {opacity: 0.6},
});
