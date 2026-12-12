import React, {memo, type ReactNode} from 'react';
import {StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import {FieldFrame} from '../atoms/FieldFrame';
import {PrimaryText} from '../atoms/PrimaryText';
import {Icon} from '../atoms/Icons';
import {Amount} from '../atoms/Amount';
import {useThemeColors} from '../hooks/useThemeColors';

interface PickerFieldProps {
  label: string;
  /** What is chosen. */
  value: string;
  /**
   * Its balance ("₹47,620.01", "you owe ₹3,180"): a line of its own under the value, kept whole as
   * every figure is. Wrapped into the value it broke inside the figure at large text (A11Y-009).
   */
  detail?: string;
  /** Opens the choice; without it the field only shows what is set (an edit whose ends are fixed). */
  onPress?: () => void;
  /** An account's or category's tile, before the words. */
  leading?: ReactNode;
  /** Outer margins. */
  style?: StyleProp<ViewStyle>;
  /** What is wrong ("Pick where it goes"): FieldFrame's error, under the box and announced (F5). */
  error?: string;
  testID?: string;
}

/**
 * A field that is tapped to choose (design audit 2026-12, X28): an account,
 * a person, a category, how often. Drawn on FieldFrame so it matches the
 * fields around it; 56 tall (it grows with the text, never clips); the label
 * over the value and a chevron at its end; one button named "label, value".
 */
export const PickerField: React.FC<PickerFieldProps> = memo(
  ({label, value, detail, onPress, leading, style, error, testID}) => {
    const colors = useThemeColors();
    return (
      <FieldFrame
        focused={false}
        error={error}
        tall
        style={style}
        testID={testID}
        leading={leading}
        trailing={
          onPress ? (
            <View testID="picker-chevron">
              <Icon name="chevron-right" size={16} color={colors.secondaryText} />
            </View>
          ) : undefined
        }
        button={{onPress, accessibilityLabel: [label, detail ? `${value} · ${detail}` : value].join(', ')}}>
        <View style={styles.words}>
          {/* F145: both wrap; at large text a cut-off balance read as a different figure. */}
          <PrimaryText token="meta" color={colors.secondaryText}>
            {label}
          </PrimaryText>
          <PrimaryText token="body" weight="medium">
            {value}
          </PrimaryText>
          {detail ? (
            <Amount token="body" weight="medium">
              {detail}
            </Amount>
          ) : null}
        </View>
      </FieldFrame>
    );
  },
);

PickerField.displayName = 'PickerField';

const styles = StyleSheet.create({
  words: {flex: 1, paddingVertical: 6},
});
