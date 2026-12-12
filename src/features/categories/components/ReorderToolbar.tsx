import React from 'react';
import {StyleSheet, View} from 'react-native';
import {TouchableOpacity} from 'react-native-gesture-handler';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {gs} from '../../../ui/globalStyles';
import type {ThemeColors} from '../../../ui/hooks/useThemeColors';

type Props = {
  reordering: boolean;
  /** False with fewer than two categories: nothing to reorder, no button. */
  canReorder: boolean;
  onToggle: () => void;
  colors: ThemeColors;
};

/**
 * The row above the category list: the drag hint while reordering, and the
 * Reorder / Done button. Out of reorder mode the hint's place is an empty
 * spacer, not an empty text: VoiceOver kept a blank text element there with
 * no description (iOS accessibility audit, iPhone 2026-11-09). With nothing
 * to reorder (Free's one income category) it takes no space at all: its empty
 * touch-height row left a gap above "Salary" (owner, 2026-11-09).
 */
export const ReorderToolbar = ({reordering, canReorder, onToggle, colors}: Props) => {
  const {t} = useTranslation();
  if (!canReorder && !reordering) {
    return null;
  }
  return (
    <View style={[gs.rowBetweenCenter, styles.bar]}>
      {reordering ? (
        <PrimaryText token="meta" color={colors.secondaryText} style={gs.flex1}>
          {t('categories.reorderHint')}
        </PrimaryText>
      ) : (
        <View style={gs.flex1} />
      )}
      {canReorder ? (
        // F77 (A-099): the 48 box is the target (a slop is not measured); the 27 chip is drawn inside it.
        <TouchableOpacity onPress={onToggle} accessibilityRole="button" style={gs.minTouchBox}>
          <View
            testID="reorder-chip"
            style={[gs.px12, gs.justifyCenter, styles.chip, {backgroundColor: colors.secondaryAccent}]}>
            <PrimaryText token="meta" weight="semibold">
              {reordering ? t('categories.reorderDone') : t('categories.reorder')}
            </PrimaryText>
          </View>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

// As drawn (canvas a-categories): a 44 dp row, the chip 27 dp tall and fully rounded.
const styles = StyleSheet.create({
  // At least 48 tall, so the chip's slop (clipped at this bar on Android) still makes a 48 target (verify
  // 2026-12-06). Minimums, not fixed heights: at the largest text a fixed 48/27 cut the label in half (F78).
  bar: {minHeight: 48},
  chip: {minHeight: 27, paddingVertical: 4, borderRadius: 14},
});
