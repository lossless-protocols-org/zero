import React, {useCallback} from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {SheetManager, ScrollView as SheetScrollView, type SheetProps} from 'react-native-actions-sheet';
import {CustomBottomSheet} from '../../../ui/molecules/CustomBottomSheet';
import {Icon} from '../../../ui/atoms/Icons';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {RowTile} from '../../../ui/molecules/Row';
import {displayCategoryName} from '../../../i18n/displayNames';
import {gs} from '../../../ui/globalStyles';
import {logRejection} from '../../../platform/errorLog';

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
    // N-02: once the sheet's Modal is gone, not on a timer (I-038, as BudgetSheet).
    logRejection(SheetManager.hide(props.sheetId).then(() => onArchive?.()));
  }, [props.sheetId, onArchive]);

  const pick = useCallback(
    (id: string) => {
      // The confirmation opens once the sheet's Modal is gone (N-02).
      logRejection(SheetManager.hide(props.sheetId).then(() => onSelect?.(id)));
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
        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb8}>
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
            <PrimaryText token="body" weight="medium" numberOfLines={1}>
              {t('categories.mergeArchiveInstead')}
            </PrimaryText>
            <PrimaryText token="meta" color={colors.secondaryText}>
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
              {/* C3: the Row's one tile (B1 §E), as on every category row. */}
              <RowTile dynamicIcon={category.icon || 'shapes'} tint={tint} />
              <PrimaryText token="body" weight="medium" numberOfLines={1} style={gs.flex1}>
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
