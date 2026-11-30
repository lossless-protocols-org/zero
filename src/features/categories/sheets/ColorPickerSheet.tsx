import {StyleSheet, TouchableOpacity, View, useWindowDimensions} from 'react-native';
import React, {useCallback, useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager, SheetProps, ScrollView as SheetScrollView} from 'react-native-actions-sheet';
import {FlashList} from '@shopify/flash-list';
import {CustomBottomSheet} from '../../../ui/atoms/CustomBottomSheet';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import allColors from '../../../../assets/jsons/categoryColors.json';
import {gs} from '../../../ui/globalStyles';

export const ColorPickerSheet: React.FC<SheetProps<'color-picker-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const selectedColor = props.payload?.selectedColor;

  const {height: screenHeight} = useWindowDimensions();

  const colorsList = useMemo(() => Object.keys(allColors), []);

  const handleSelectColor = useCallback(
    (color: string) => {
      props.payload?.onSelect?.(color);
    },
    [props.payload],
  );

  const renderColorItem = useCallback(
    ({item: color, index}: {item: string; index: number}) => (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('sheets.colourOption', {index: index + 1, total: colorsList.length})}
        accessibilityState={{selected: selectedColor === color}}
        style={[
          styles.cell,
          gs.center,
          gs.rounded8,
          {backgroundColor: selectedColor === color ? colors.primaryText : undefined},
        ]}
        onPress={() => handleSelectColor(color)}>
        <View style={[gs.size36, gs.rounded18, {backgroundColor: color}]} />
      </TouchableOpacity>
    ),
    [selectedColor, colors.primaryText, handleSelectColor, t, colorsList.length],
  );

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: t('sheets.selectColor'),
        showCloseButton: true,
        onClosePress: () => {
          void SheetManager.hide(props.sheetId);
        },
      }}
      gestureEnabled>
      {/* Viewport-relative: a fixed height is cramped on small phones and
          wastes space on tablets. */}
      <View style={[styles.grid, {height: screenHeight * 0.45}]}>
        <FlashList
          renderScrollComponent={SheetScrollView}
          data={colorsList}
          renderItem={renderColorItem}
          numColumns={6}
          keyExtractor={(color: string) => color}
        />
      </View>
    </CustomBottomSheet>
  );
});

// As drawn (canvas a-iconpick, a-colourpick): six to a row, 56 dp tall, 6 dp apart, 16 dp from the sides.
const styles = StyleSheet.create({
  grid: {paddingHorizontal: 13, paddingTop: 10},
  cell: {height: 56, marginHorizontal: 3, marginBottom: 6},
});
