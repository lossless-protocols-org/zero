import React from 'react';
import {StyleSheet, View} from 'react-native';
import {PrimaryText} from '../atoms/PrimaryText';
import {Amount} from '../atoms/Amount';
import type {ThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';

/**
 * A label and its figure in a column (the `kv` rows of boards a-account and
 * a-networth). A20: at large text the label wraps and the line grows; the
 * figure never shrinks to make room.
 */
export const FigureLine: React.FC<{label: string; figure: string; color?: string; bold?: boolean}> = ({
  label,
  figure,
  color,
  bold = false,
}) => (
  <View style={[gs.rowBetweenCenter, styles.line]} accessible accessibilityLabel={[label, figure].join(', ')}>
    <PrimaryText token="meta" weight={bold ? 'semibold' : 'regular'} style={styles.label}>
      {label}
    </PrimaryText>
    <Amount token="meta" weight={bold ? 'semibold' : 'medium'} color={color} style={styles.figure}>
      {figure}
    </Amount>
  </View>
);

/** A quiet line under a figure, at its right: its parts, or its gross (thesis S5, S6). */
export const FigureNote: React.FC<{text: string; colors: ThemeColors}> = ({text, colors}) => (
  <PrimaryText token="meta" color={colors.secondaryText} style={gs.textRight}>
    {text}
  </PrimaryText>
);

/** The rule over a sum's result. */
export const FigureRule: React.FC<{colors: ThemeColors}> = ({colors}) => (
  <View style={[gs.hairline, gs.mt6, gs.mb3, {backgroundColor: colors.inputBorder}]} />
);

const styles = StyleSheet.create({
  line: {minHeight: 26, paddingVertical: 2, gap: 8},
  label: {flexShrink: 1},
  figure: {flexShrink: 0},
});
