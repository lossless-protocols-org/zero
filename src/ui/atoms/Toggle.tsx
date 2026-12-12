import React from 'react';
import {StyleSheet, View} from 'react-native';
import {useThemeColors} from '../hooks/useThemeColors';

/**
 * The drawn switch at the end of a ToggleRow (canvas a-settings; X8): a
 * 44 × 26 track, `positive` when on, with a white knob. It only shows the
 * state; the row is the control (role switch, checked), so it is hidden from
 * assistive tech.
 */
export const Toggle: React.FC<{on: boolean}> = ({on}) => {
  const colors = useThemeColors();
  return (
    <View
      testID={on ? 'toggle-on' : 'toggle-off'}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.track, {backgroundColor: on ? colors.positive : colors.inputBorder}]}>
      <View style={[styles.knob, on ? styles.knobOn : styles.knobOff, {backgroundColor: colors.sameWhite}]} />
    </View>
  );
};

const styles = StyleSheet.create({
  track: {width: 44, height: 26, borderRadius: 13},
  knob: {position: 'absolute', top: 3, width: 20, height: 20, borderRadius: 10},
  knobOn: {right: 3},
  knobOff: {left: 3},
});
