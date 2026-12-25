import React from 'react';
import {StyleSheet, View} from 'react-native';
import {SectionHeader} from '../../../ui/molecules/SectionHeader';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {SPACE, gs} from '../../../ui/globalStyles';

interface SettingsSectionProps {
  /** Left out for a section that is one self-explaining row (ST9: Delete all data). */
  title?: string;
  children: React.ReactNode;
}

/** A Settings card, titled or not; draws the divider between its rows itself. */
export const SettingsSection: React.FC<SettingsSectionProps> = ({title, children}) => {
  const colors = useThemeColors();
  const rows = React.Children.toArray(children);
  return (
    <>
      {title ? <SectionHeader title={title} /> : <View style={styles.untitled} />}
      <View style={[gs.rounded12, gs.overflowHidden, {backgroundColor: colors.containerColor}]}>
        {rows.map((row, index) => (
          <React.Fragment key={React.isValidElement(row) && row.key !== null ? row.key : index}>
            {/* Full width, as drawn (canvas a-settings). */}
            {index > 0 ? <View style={[styles.divider, {backgroundColor: colors.divider}]} /> : null}
            {row}
          </React.Fragment>
        ))}
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  divider: {height: 1},
  untitled: {height: SPACE.xl},
});
