import React from 'react';
import {StyleSheet, View} from 'react-native';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';

/**
 * The switch drawn at the end of a Settings toggle row (canvas a-settings):
 * a 44 × 26 track, green when on, with a white knob. It only shows the state;
 * the row is the control (role switch, checked), so it is hidden from
 * assistive tech.
 */
export const SettingsSwitch: React.FC<{on: boolean}> = ({on}) => {
  const colors = useThemeColors();
  return (
    <View
      testID={on ? 'settings-switch-on' : 'settings-switch-off'}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.track, {backgroundColor: on ? colors.accentGreen : colors.inputBorder}]}>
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
