import React from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {AMOUNT_FONT_CAP} from '../../../ui/atoms/Amount';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs} from '../../../ui/globalStyles';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';

interface PlanOptionProps {
  title: string;
  /** The store's own price text inside its sentence ("₹699.00 a year"). */
  price: string;
  /** The launch price note, on the yearly plan while it runs. */
  note?: string | null;
  selected: boolean;
  onSelect: () => void;
  disabled: boolean;
}

/**
 * One plan of zero Pro as a choice (owner 2026-12-14): a full-width row with
 * its name, the store's price as its largest line (G-08), and its launch note.
 * The chosen one has a filled mark and a heavier edge, never colour alone.
 * Choosing does not buy: the sheet's one button (BuyBar) does.
 */
export const PlanOption: React.FC<PlanOptionProps> = ({title, price, note, selected, onSelect, disabled}) => {
  const colors = useThemeColors();
  const edge = selected ? colors.primaryText : colors.divider;
  return (
    <TouchableOpacity
      onPress={onSelect}
      disabled={disabled}
      activeOpacity={0.7}
      accessibilityRole="radio"
      accessibilityLabel={note ? `${title}, ${price}. ${note}` : `${title}, ${price}`}
      accessibilityState={{checked: selected, disabled}}
      style={[
        gs.row,
        gs.gap12,
        gs.rounded12,
        styles.row,
        selected ? styles.chosen : styles.unchosen,
        {borderColor: edge, backgroundColor: colors.primaryBackground},
      ]}>
      <View style={[gs.center, styles.mark, {borderColor: selected ? colors.primaryText : colors.secondaryText}]}>
        {selected ? (
          <View testID="plan-option-dot" style={[styles.dot, {backgroundColor: colors.primaryText}]} />
        ) : null}
      </View>
      <View style={gs.flex1}>
        <PrimaryText token="meta" weight="semibold" color={colors.secondaryText}>
          {title}
        </PrimaryText>
        {/* G-08: the price is the row's largest line; it grows with the text size as amounts do and wraps whole. */}
        <PrimaryText token="barTitle" weight="semibold" variant="number" maxFontSizeMultiplier={AMOUNT_FONT_CAP}>
          {price}
        </PrimaryText>
        {note ? (
          <PrimaryText token="meta" color={colors.positive} style={styles.note}>
            {note}
          </PrimaryText>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  // Padding less one point where the chosen edge is two: the content does not move when chosen.
  row: {minHeight: 60},
  chosen: {borderWidth: 2, paddingVertical: 9, paddingHorizontal: 13},
  unchosen: {borderWidth: 1, paddingVertical: 10, paddingHorizontal: 14},
  mark: {width: 22, height: 22, borderRadius: 11, borderWidth: 2, marginTop: 2},
  dot: {width: 10, height: 10, borderRadius: 5},
  note: {marginTop: 4, lineHeight: 16},
});
