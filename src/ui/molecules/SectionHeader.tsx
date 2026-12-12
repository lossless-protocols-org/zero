import React from 'react';
import {StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle} from 'react-native';
import {Icon} from '../atoms/Icons';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {SPACE, gs} from '../globalStyles';

interface SectionHeaderProps {
  /** Sentence case, as written: nothing is uppercased here. */
  title: string;
  /** A figure at the end: the section's subtotal. */
  trailing?: string;
  /** The figure's own colour (what is owed, what is yours); the heading's when left out. */
  trailingColor?: string;
  /** Words at the end in place of a figure ("below zero = you owe", A9): meta, quiet, wraps. */
  note?: string;
  /** attention: the words in amber, for a group the user has to act on ("1 needs you"). */
  tone?: 'default' | 'attention';
  /** The whole heading opens something: a 48 dp row with a chevron. */
  onPress?: () => void;
  /**
   * The heading folds its section (Coming up's "Before 1 Jan"): the chevron points down when open,
   * right when folded, and a screen reader hears expanded or collapsed. Left out: it opens something.
   */
  expanded?: boolean;
  /**
   * What the heading says when the words alone are not enough ("Coming up, ₹4,000, opens the list";
   * a day's "Today, spent ₹52, money in ₹2"). A static heading with one is read as one header.
   */
  accessibilityLabel?: string;
  /** Said after the label, once for the section ("Plans, not in any total", P5-L5). */
  accessibilityHint?: string;
  /** Stops the words growing past this OS text size (Home's Coming up heading, H1: uncapped it wrapped to three lines). */
  maxFontSizeMultiplier?: number;
  /** Only to move the heading off a screen's first line; the 16 / 8 rhythm is the rule. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The one section heading (design audit 2026-12, X14, P4-C3; B5 build spec
 * §3): 13 semibold in the quiet text colour, a header to screen readers,
 * 16 above and 8 below (24 until the owner walk of 2026-12-12). It replaced seven heading styles (green, orange and
 * grey, 11 and 12, uppercase by transform or by the strings).
 */
export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  trailing,
  trailingColor,
  note,
  tone = 'default',
  onPress,
  expanded,
  accessibilityLabel,
  accessibilityHint,
  maxFontSizeMultiplier,
  style,
  testID,
}) => {
  const colors = useThemeColors();
  const color = tone === 'attention' ? colors.attention : colors.secondaryText;
  const content = (
    <>
      <PrimaryText
        token="meta"
        weight="semibold"
        color={color}
        accessibilityRole={onPress ? undefined : 'header'}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        style={styles.title}>
        {title}
      </PrimaryText>
      {trailing ? (
        // No line cap: at the largest text sizes the figure wraps under the heading (IOS-7).
        <PrimaryText
          token="meta"
          weight="semibold"
          variant="number"
          color={trailingColor ?? color}
          style={gs.flexShrink}>
          {trailing}
        </PrimaryText>
      ) : null}
      {note ? (
        <View style={gs.flexShrink} testID={testID ? `${testID}-note` : 'heading-note'}>
          <PrimaryText token="meta" color={colors.secondaryText}>
            {note}
          </PrimaryText>
        </View>
      ) : null}
      {onPress ? (
        <View testID={testID ? `${testID}-chevron` : undefined}>
          <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16} color={colors.secondaryText} />
        </View>
      ) : null}
    </>
  );
  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? [title, trailing].filter(Boolean).join(', ')}
        accessibilityHint={accessibilityHint}
        accessibilityState={expanded === undefined ? undefined : {expanded}}
        testID={testID}
        style={[styles.box, styles.pressable, style]}>
        {content}
      </TouchableOpacity>
    );
  }
  return accessibilityLabel ? (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      testID={testID}
      style={[styles.box, style]}>
      {content}
    </View>
  ) : (
    <View testID={testID} style={[styles.box, style]}>
      {content}
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACE.sm,
    // 16, was 24 (owner walk 2026-12-12: Home, Money and Debts lists were too airy).
    marginTop: SPACE.lg,
    marginBottom: SPACE.sm,
  },
  // A heading that opens something is a 48 touch box (a day's header on Home). Its line is centred in
  // the box (flexWrap packed it at the top, leaving 30 of empty box under the words), and the 16 / 8
  // margins fold into the box: its own room (about 15) above and below the words, nothing more
  // (owner walk 2026-12-12: the gap from a day's header to its first row was too much).
  pressable: {minHeight: 48, alignContent: 'center', marginTop: 0, marginBottom: 0},
  // F57: the title takes the free room, so a figure and the chevron sit together at the end
  // (space-between floated the figure mid-row on a pressable heading).
  title: {flexGrow: 1, flexShrink: 1},
});
