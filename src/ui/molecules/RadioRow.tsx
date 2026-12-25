import React from 'react';
import {StyleSheet, View} from 'react-native';
import {Row} from './Row';
import {useThemeColors} from '../hooks/useThemeColors';
import type {IconName} from '../atoms/IconRegistry';

interface RadioRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  selected: boolean;
  onSelect: () => void;
  testID?: string;
}

/** The drawn radio: only shows the state, so it is hidden from assistive tech (the row is the radio). */
const RadioMark: React.FC<{on: boolean}> = ({on}) => {
  const colors = useThemeColors();
  return (
    <View
      testID={on ? 'radio-on' : 'radio-off'}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.ring, {borderColor: on ? colors.primaryText : colors.secondaryText}]}>
      {on ? <View style={[styles.dot, {backgroundColor: colors.primaryText}]} /> : null}
    </View>
  );
};

/**
 * One choice of a list (design audit 2026-12, X12): a Row with a fixed
 * trailing radio, the chosen one in ink. The whole row is the target and the
 * control (role radio, checked). Two or three side by side are a
 * SegmentedControl instead.
 */
export const RadioRow: React.FC<RadioRowProps> = ({title, subtitle, icon, selected, onSelect, testID}) => (
  <Row
    title={title}
    subtitle={subtitle}
    icon={icon}
    onPress={onSelect}
    trailing={<RadioMark on={selected} />}
    chevron={false}
    density="compact"
    accessibilityRole="radio"
    accessibilityState={{checked: selected}}
    testID={testID}
  />
);

const styles = StyleSheet.create({
  ring: {width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  dot: {width: 10, height: 10, borderRadius: 5},
});
