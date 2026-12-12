import React from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';

interface ChoiceChipsProps<K> {
  choices: ReadonlyArray<{key: K; label: string}>;
  value: K;
  onChange: (key: K) => void;
}

/** 40 to look at, 48 to touch: the SegmentedControl's measure (X12). */
const HIT_SLOP = {top: 4, bottom: 4};

/** One choice of a few, as chips in a row (a radio group to screen readers). */
export const ChoiceChips = <K extends string | number | null>({choices, value, onChange}: ChoiceChipsProps<K>) => {
  const colors = useThemeColors();
  return (
    <View style={[gs.row, gs.wrap, gs.gap8, gs.mb15]} accessibilityRole="radiogroup">
      {choices.map(choice => {
        const selected = choice.key === value;
        return (
          <TouchableOpacity
            key={String(choice.key)}
            onPress={() => onChange(choice.key)}
            accessibilityRole="radio"
            accessibilityState={{checked: selected}}
            hitSlop={HIT_SLOP}
            style={[
              gs.py8,
              gs.px14,
              gs.rounded12,
              styles.chip,
              {backgroundColor: selected ? colors.primaryText : colors.controlFill},
            ]}>
            <PrimaryText token="meta" weight="semibold" color={selected ? colors.onInk : colors.secondaryText}>
              {choice.label}
            </PrimaryText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  chip: {minHeight: 40, justifyContent: 'center'},
});
