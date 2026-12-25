import React from 'react';
import {StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import {useThemeColors} from '../hooks/useThemeColors';
import {gs} from '../globalStyles';
import {SectionHeader} from './SectionHeader';
import {RowInsetContext} from '../rowInset';

interface ListSectionProps {
  /** The small heading over the card. Left out: a card with no heading. */
  title?: string;
  /** A figure beside the heading: the group's subtotal. */
  trailing?: string;
  /** The trailing figure's own colour (red for what is owed, green for what is yours); the heading's when left out. */
  trailingColor?: string;
  /** 'attention': the heading is amber, for a group the user has to act on (SectionHeader). */
  tone?: 'default' | 'attention';
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * A group of rows in one card, with dividers between them and a small
 * heading over it: the list shape Settings always had, shared so every
 * screen's lists read the same (UX revamp v2, rule "lists are grouped cards").
 * Falsy children are skipped, so `{cond ? <Row/> : null}` leaves no divider.
 */
export const ListSection: React.FC<ListSectionProps> = ({
  title,
  trailing,
  trailingColor,
  tone = 'default',
  children,
  style,
}) => {
  const colors = useThemeColors();
  const rows = React.Children.toArray(children);
  if (rows.length === 0) {
    return null;
  }
  return (
    <View style={style}>
      {title ? <SectionHeader title={title} trailing={trailing} trailingColor={trailingColor} tone={tone} /> : null}
      <View style={[gs.rounded12, gs.overflowHidden, {backgroundColor: colors.containerColor}]}>
        {/* A card: its rows are inset, also inside a form's body (RowInsetContext). */}
        <RowInsetContext.Provider value={true}>
          {rows.map((row, index) => (
            <React.Fragment key={React.isValidElement(row) && row.key !== null ? row.key : index}>
              {index > 0 ? <View style={[gs.mx16, styles.divider, {backgroundColor: colors.divider}]} /> : null}
              {row}
            </React.Fragment>
          ))}
        </RowInsetContext.Provider>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  divider: {height: 1},
});
