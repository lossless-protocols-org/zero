import React from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {PrimaryText} from '../atoms/PrimaryText';
import {Icon} from '../atoms/Icons';
import {useThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';

interface EntryLineProps {
  /** The quiet name on the left ("Account", "Into", "Repeat", "Back to"). */
  label: string;
  /** What is chosen now, on the right ("Northwind", "Never"). */
  value: string;
  onPress: () => void;
  testID?: string;
}

/**
 * One line of an entry form (canvas 2026-11-21, boards a-add, a-add-in,
 * a-refund): a label, and what is chosen with a chevron, 44 dp tall. Tapping
 * it opens the choice. Nothing is a dropdown.
 */
export const EntryLine: React.FC<EntryLineProps> = ({label, value, onPress, testID}) => {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={[label, value].join(', ')}
      testID={testID}
      style={[gs.rowBetweenCenter, gs.mt10, styles.line]}>
      <PrimaryText token="body" weight="medium">
        {label}
      </PrimaryText>
      <View style={[gs.rowCenter, gs.gap8, gs.flexShrink, gs.ml12]}>
        <PrimaryText token="body" weight="medium" numberOfLines={1} style={gs.flexShrink}>
          {value}
        </PrimaryText>
        <Icon name="chevron-right" size={16} color={colors.secondaryText} />
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  // E-11: a least height; a fixed 44 cut the label at the largest text.
  line: {minHeight: 44},
});
