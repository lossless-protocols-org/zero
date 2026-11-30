import React from 'react';
import {View} from 'react-native';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Amount} from '../../../ui/atoms/Amount';
import type {ThemeColors} from '../../../ui/hooks/useThemeColors';
import {gs} from '../../../ui/globalStyles';

/** A label and its figure in a column (the `kv` rows of boards a-account and a-networth). */
export const FigureLine: React.FC<{label: string; figure: string; color?: string; bold?: boolean}> = ({
  label,
  figure,
  color,
  bold = false,
}) => (
  <View style={[gs.rowBetweenCenter, gs.h26]} accessible accessibilityLabel={[label, figure].join(', ')}>
    <PrimaryText size={13} weight={bold ? 'semibold' : 'regular'}>
      {label}
    </PrimaryText>
    <Amount size={13} weight={bold ? 'semibold' : 'medium'} color={color}>
      {figure}
    </Amount>
  </View>
);

/** A quiet line under a figure, at its right: its parts, or its gross (thesis S5, S6). */
export const FigureNote: React.FC<{text: string; colors: ThemeColors}> = ({text, colors}) => (
  <PrimaryText size={11} color={colors.secondaryText} style={gs.textRight}>
    {text}
  </PrimaryText>
);

/** The rule over a sum's result. */
export const FigureRule: React.FC<{colors: ThemeColors}> = ({colors}) => (
  <View style={[gs.hairline, gs.mt6, gs.mb3, {backgroundColor: colors.inputBorder}]} />
);
