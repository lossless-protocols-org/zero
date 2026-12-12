import React from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Amount} from '../../../ui/atoms/Amount';
import {ListSection} from '../../../ui/molecules/ListSection';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {useLargeText} from '../../../ui/hooks/useLargeText';
import {gs} from '../../../ui/globalStyles';

interface TrendCategoryRowsProps {
  title: string;
  /** Beside the title: what the amounts cover, the stretch ("6 months") or the tapped month (T1). */
  trailing: string;
  rows: ReadonlyArray<{
    id: string;
    name: string;
    /** The category's spending in each month shown, oldest first. */
    series: readonly number[];
    /** The category's sum over the stretch, or the tapped month's amount (T1), formatted. */
    amount: string;
    spoken: string;
  }>;
  /** The category shown in the big chart, if any. */
  selectedId: string | null;
  /** What tapping a row does, for a screen reader. */
  hint: string;
  onPress: (id: string) => void;
}

const SPARK_HEIGHT = 16;

/**
 * The categories that matter in the months shown (Trends redesign): each with
 * a small chart of its months and its amount over them, or in the tapped
 * month (T1, board a-trends: no month-on-month change here). Tapping a row
 * shows that category in the big chart; again, all spending.
 */
export const TrendCategoryRows: React.FC<TrendCategoryRowsProps> = ({
  title,
  trailing,
  rows,
  selectedId,
  hint,
  onPress,
}) => {
  const colors = useThemeColors();
  const largeText = useLargeText();
  return (
    <ListSection title={title} trailing={trailing}>
      {rows.map(row => {
        const selected = row.id === selectedId;
        const top = Math.max(0, ...row.series);
        return (
          <TouchableOpacity
            key={row.id}
            onPress={() => onPress(row.id)}
            accessibilityRole="button"
            accessibilityLabel={row.spoken}
            accessibilityHint={hint}
            accessibilityState={{selected}}
            activeOpacity={0.7}
            style={[
              gs.rowBetweenCenter,
              gs.gap10,
              gs.px16,
              gs.py10,
              gs.minTouch,
              // TRD-026 (F78): at large text the name was cut ("Shopp…"); it takes a line of its own, whole,
              // with the months and the amount under it.
              largeText && gs.wrap,
              selected && {backgroundColor: colors.secondaryAccent},
            ]}>
            <PrimaryText
              token="meta"
              weight={selected ? 'bold' : 'medium'}
              numberOfLines={largeText ? undefined : 1}
              style={largeText ? styles.nameWhole : gs.flex1}>
              {row.name}
            </PrimaryText>
            <View style={[gs.row, gs.itemsEnd, gs.gap2, styles.spark]}>
              {row.series.map((value, index) => {
                const height = top > 0 && value > 0 ? Math.max((value / top) * SPARK_HEIGHT, 2) : 1;
                // The last bar is the newest month: the one the eye should land on.
                const backgroundColor = index === row.series.length - 1 ? colors.primaryText : colors.secondaryText;
                return <View key={index} style={[styles.sparkBar, {height, backgroundColor}]} />;
              })}
            </View>
            <View style={[gs.itemsEnd, styles.figures]}>
              <Amount token="meta" weight="medium">
                {row.amount}
              </Amount>
            </View>
          </TouchableOpacity>
        );
      })}
    </ListSection>
  );
};

const styles = StyleSheet.create({
  spark: {height: SPARK_HEIGHT},
  sparkBar: {width: 3, borderRadius: 1},
  figures: {minWidth: 72, flexShrink: 1},
  nameWhole: {flexBasis: '100%'},
});
