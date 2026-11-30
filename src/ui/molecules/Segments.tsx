import React from 'react';
import {TouchableOpacity, View} from 'react-native';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';

/** Two choices side by side, one dark when chosen (the `seg` buttons of the boards). */
export const Segments = <K extends string>({
  choices,
  value,
  onChange,
  disabled = false,
}: {
  choices: ReadonlyArray<{key: K; label: string}>;
  value: K;
  onChange: (key: K) => void;
  disabled?: boolean;
}) => {
  const colors = useThemeColors();
  return (
    <View style={[gs.row, gs.gap8]}>
      {choices.map(choice => {
        const chosen = choice.key === value;
        return (
          <TouchableOpacity
            key={choice.key}
            onPress={() => onChange(choice.key)}
            disabled={disabled && !chosen}
            accessibilityRole="button"
            accessibilityState={{selected: chosen, disabled: disabled && !chosen}}
            accessibilityLabel={choice.label}
            style={[
              gs.flex1,
              gs.h45,
              gs.rounded12,
              gs.center,
              disabled && !chosen && gs.dimmed,
              {backgroundColor: chosen ? colors.primaryText : colors.secondaryAccent},
            ]}>
            <PrimaryText size={14} weight="medium" color={chosen ? colors.buttonText : colors.secondaryText}>
              {choice.label}
            </PrimaryText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};
