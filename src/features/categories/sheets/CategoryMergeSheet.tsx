import React, {useCallback} from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {SheetManager, ScrollView as SheetScrollView, type SheetProps} from 'react-native-actions-sheet';
import {CustomBottomSheet} from '../../../ui/atoms/CustomBottomSheet';
import {Icon} from '../../../ui/atoms/Icons';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {hexToRgba} from '../../../ui/colorUtils';
import {displayCategoryName} from '../../../i18n/displayNames';
import {gs} from '../../../ui/globalStyles';

/**
 * Where the entries of a category being deleted should go (thesis section 4,
 * "Merging"): the other active categories of its kind, as the Categories tab
 * lists them. Picking one hands it back; the caller confirms and merges.
 */
export const CategoryMergeSheet: React.FC<SheetProps<'category-merge-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const {name, uses, categories, onSelect, onArchive} = props.payload ?? {};

  const archiveInstead = useCallback(() => {
    void SheetManager.hide(props.sheetId);
    setTimeout(() => onArchive?.(), 250);
  }, [props.sheetId, onArchive]);

  const pick = useCallback(
    (id: string) => {
      void SheetManager.hide(props.sheetId);
      // Let the sheet finish closing before the confirmation opens.
      setTimeout(() => onSelect?.(id), 250);
    },
    [props.sheetId, onSelect],
  );

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: t('categories.mergeTitle'),
        showCloseButton: true,
        onClosePress: () => {
          void SheetManager.hide(props.sheetId);
        },
      }}
      gestureEnabled>
      <View style={[gs.px16, gs.pt10]}>
        <PrimaryText size={13} color={colors.secondaryText} style={gs.mb8}>
          {t('categories.mergeBody', {count: uses ?? 0, name: name ?? ''})}
        </PrimaryText>
      </View>
      {onArchive ? (
        // M14b: the choice that keeps everything, above the irreversible one.
        <TouchableOpacity
          onPress={archiveInstead}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={t('categories.mergeArchiveInstead')}
          accessibilityHint={t('categories.mergeArchiveNote')}
          testID="merge-archive-instead"
          style={[gs.rowCenter, gs.gap12, gs.mx16, gs.mb8, styles.option]}>
          <View style={[gs.size36, gs.rounded10, gs.center, {backgroundColor: colors.secondaryAccent}]}>
            <Icon name="archive" size={18} color={colors.primaryText} />
          </View>
          <View style={gs.flex1}>
            <PrimaryText size={14} weight="medium" numberOfLines={1}>
              {t('categories.mergeArchiveInstead')}
            </PrimaryText>
            <PrimaryText size={12} color={colors.secondaryText}>
              {t('categories.mergeArchiveNote')}
            </PrimaryText>
          </View>
        </TouchableOpacity>
      ) : null}
      <SheetScrollView style={styles.list} contentContainerStyle={[gs.px16, gs.pb10]}>
        {(categories ?? []).map(category => {
          const label = displayCategoryName(category.name, t);
          const tint = category.color || colors.primaryText;
          return (
            <TouchableOpacity
              key={category.id}
              onPress={() => pick(category.id)}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel={label}
              testID={`merge-into-${category.id}`}
              style={[gs.rowCenter, gs.gap12, styles.option]}>
              <View style={[gs.size36, gs.rounded10, gs.center, {backgroundColor: hexToRgba(tint, 0.094)}]}>
                <Icon dynamicName={category.icon || 'shapes'} size={18} color={tint} />
              </View>
              <PrimaryText size={14} weight="medium" numberOfLines={1} style={gs.flex1}>
                {label}
              </PrimaryText>
            </TouchableOpacity>
          );
        })}
      </SheetScrollView>
    </CustomBottomSheet>
  );
});

const styles = StyleSheet.create({
  list: {maxHeight: 420},
  option: {minHeight: 52},
});
