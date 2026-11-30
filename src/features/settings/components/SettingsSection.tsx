import React from 'react';
import {StyleSheet, View} from 'react-native';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {gs} from '../../../ui/globalStyles';

interface SettingsSectionProps {
  title: string;
  children: React.ReactNode;
}

/** A titled Settings card; draws the divider between its rows itself. */
export const SettingsSection: React.FC<SettingsSectionProps> = ({title, children}) => {
  const colors = useThemeColors();
  const rows = React.Children.toArray(children);
  return (
    <>
      <PrimaryText
        size={11}
        weight="semibold"
        color={colors.accentGreen}
        style={[gs.mt20, gs.mb6, styles.title]}
        accessibilityRole="header">
        {title}
      </PrimaryText>
      <View style={[gs.rounded12, gs.overflowHidden, {backgroundColor: colors.containerColor}]}>
        {rows.map((row, index) => (
          <React.Fragment key={React.isValidElement(row) && row.key !== null ? row.key : index}>
            {/* Full width, as drawn (canvas a-settings). */}
            {index > 0 ? <View style={[styles.divider, {backgroundColor: colors.secondaryAccent}]} /> : null}
            {row}
          </React.Fragment>
        ))}
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  title: {letterSpacing: 0.8, marginHorizontal: 2},
  divider: {height: 1},
});
