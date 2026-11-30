import {StyleSheet, TouchableOpacity, View} from 'react-native';
import React, {useCallback, memo} from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../ui/atoms/FormScroll';
import {AppHeader} from '../../../ui/atoms/AppHeader';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Icon} from '../../../ui/atoms/Icons';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {goBack} from '../../../platform/navigationUtils';
import {categorySchema} from '../../../i18n/validationSchema';
import {displayCategoryName} from '../../../i18n/displayNames';
import {SheetManager} from 'react-native-actions-sheet';
import {logRejection} from '../../../platform/errorLog';
import {gs} from '../../../ui/globalStyles';
import {useCategoryForm, type EditedCategory} from '../hooks/useCategoryForm';
import type {CategoryChoice, CategoryKind} from '../../../domain/types';

interface CategoryEntryProps {
  /** The category being edited; absent when adding one. */
  editing?: EditedCategory;
  /** What a new category is for; an edit keeps its own kind. */
  kind?: CategoryKind;
}

const CategoryEntryComponent: React.FC<CategoryEntryProps> = ({editing, kind = 'expense'}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const {
    categoryName,
    setCategoryName,
    selectedIcon,
    setSelectedIcon,
    selectedColor,
    setSelectedColor,
    selectedCategories,
    selectedCategoryNames,
    toggleCategorySelection,
    filteredCategories,
    isDuplicate,
    isValid,
    save,
    kind: formKind,
  } = useCategoryForm(editing, kind);

  const handleOpenIconPicker = useCallback(() => {
    void SheetManager.show('icon-picker-sheet', {
      payload: {
        selectedIcon: selectedIcon ?? undefined,
        onSelect: (icon: string) => {
          setSelectedIcon(icon);
          void SheetManager.hide('icon-picker-sheet');
        },
      },
    });
  }, [selectedIcon, setSelectedIcon]);

  const handleOpenColorPicker = useCallback(() => {
    void SheetManager.show('color-picker-sheet', {
      payload: {
        selectedColor: selectedColor ?? undefined,
        onSelect: (color: string) => {
          setSelectedColor(color);
          void SheetManager.hide('color-picker-sheet');
        },
      },
    });
  }, [selectedColor, setSelectedColor]);

  const renderDefaultCategoryItem = useCallback(
    (category: CategoryChoice) => {
      const isSelected = selectedCategoryNames.has(category.name);

      return (
        <TouchableOpacity
          key={category.name}
          onPress={() => toggleCategorySelection(category)}
          activeOpacity={0.7}
          // 36 dp as drawn; the slop brings the touch target to 44.
          hitSlop={CHIP_SLOP}
          accessibilityRole="button"
          accessibilityState={{selected: isSelected}}
          accessibilityLabel={displayCategoryName(category.name, t)}>
          <View
            style={[
              styles.chip,
              gs.px14,
              gs.mr8,
              gs.mb8,
              gs.rounded12,
              gs.rowCenter,
              gs.gap6,
              {backgroundColor: isSelected ? colors.primaryText : colors.containerColor},
            ]}>
            {category.icon ? (
              <Icon dynamicName={category.icon} size={16} color={isSelected ? colors.buttonText : colors.primaryText} />
            ) : null}
            <PrimaryText
              size={13}
              weight={isSelected ? 'semibold' : 'regular'}
              numberOfLines={1}
              style={gs.maxW220}
              color={isSelected ? colors.buttonText : colors.primaryText}>
              {displayCategoryName(category.name, t)}
            </PrimaryText>
          </View>
        </TouchableOpacity>
      );
    },
    [colors, selectedCategoryNames, toggleCategorySelection, t],
  );

  return (
    <PrimaryView colors={colors}>
      <FormScroll>
        <View>
          <View style={[gs.mb20, gs.mt20]}>
            <AppHeader
              onPress={goBack}
              colors={colors}
              text={
                editing
                  ? t('category.editTitle')
                  : formKind === 'income'
                    ? t('category.addIncomeTitle')
                    : t('category.addTitle')
              }
            />
          </View>

          <CustomInput
            colors={colors}
            input={categoryName}
            setInput={setCategoryName}
            placeholder={t('category.namePlaceholder')}
            label={t('category.nameLabel')}
            schema={categorySchema}
            externalError={isDuplicate ? t('validation.duplicateCategory') : undefined}
          />

          <PrimaryText size={12} color={colors.secondaryText} style={styles.label}>
            {t('category.appearanceLabel')}
          </PrimaryText>
          <View style={[gs.row, gs.gap8]}>
            <TouchableOpacity
              onPress={handleOpenIconPicker}
              accessibilityRole="button"
              activeOpacity={0.7}
              style={[
                gs.py10,
                gs.px14,
                gs.rounded12,
                gs.rowCenter,
                gs.gap10,
                gs.flex1,
                {backgroundColor: colors.secondaryAccent},
              ]}>
              <View style={[gs.size32, gs.roundedFull, gs.center, {backgroundColor: colors.containerColor}]}>
                {/* An icon is always shown (shapes until one is picked), so the action is always "Change" (CAT-3). */}
                <Icon dynamicName={selectedIcon ?? 'shapes'} size={16} color={colors.primaryText} />
              </View>
              <View style={gs.flex1}>
                <PrimaryText size={11} color={colors.secondaryText}>
                  {t('category.iconLabel')}
                </PrimaryText>
                <PrimaryText size={13} weight="medium">
                  {t('common.change')}
                </PrimaryText>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleOpenColorPicker}
              accessibilityRole="button"
              activeOpacity={0.7}
              style={[
                gs.py10,
                gs.px14,
                gs.rounded12,
                gs.rowCenter,
                gs.gap10,
                gs.flex1,
                {backgroundColor: colors.secondaryAccent},
              ]}>
              <View
                style={[gs.size32, gs.roundedFull, gs.center, {backgroundColor: selectedColor ?? colors.accentGreen}]}
              />
              <View style={gs.flex1}>
                <PrimaryText size={11} color={colors.secondaryText}>
                  {t('category.colorLabel')}
                </PrimaryText>
                <PrimaryText size={13} weight="medium">
                  {t('common.change')}
                </PrimaryText>
              </View>
            </TouchableOpacity>
          </View>

          {filteredCategories.length !== 0 && !editing ? (
            <>
              <PrimaryText size={11} color={colors.secondaryText} style={[gs.textCenter, styles.defaultsLine]}>
                {t('category.orPickFromDefaults')}
              </PrimaryText>
              {/* Wrapped, not a non-scrolling horizontal list: ten chips in one
                row overflowed narrow phones and the last ones could not be
                reached at all (bug sheet #12). */}
              <View style={[gs.row, gs.wrap]}>{filteredCategories.map(renderDefaultCategoryItem)}</View>
            </>
          ) : null}

          {/* Right under the form, as drawn (canvas a-cat-add), with what a category is under it. */}
          <View style={styles.button}>
            <PrimaryButton
              onPress={() => logRejection(save())}
              colors={colors}
              buttonTitle={editing ? t('common.update') : t('common.add')}
              // A duplicate typed name blocks saving even when chips are picked:
              // otherwise the chips would save and the typed name silently would not.
              disabled={isDuplicate || (!isValid && selectedCategories.length === 0)}
            />
          </View>
          <PrimaryText size={11} color={colors.secondaryText} style={styles.note}>
            {t('category.whatItIs')}
          </PrimaryText>
        </View>
      </FormScroll>
    </PrimaryView>
  );
};

export const CategoryEntry = memo(CategoryEntryComponent);

const CHIP_SLOP = {top: 4, bottom: 4, left: 0, right: 0};

// As drawn (canvas a-cat-add).
const styles = StyleSheet.create({
  label: {marginTop: 4, marginBottom: 6},
  defaultsLine: {marginTop: 18, marginBottom: 12, lineHeight: 15},
  chip: {height: 36},
  button: {marginTop: 8},
  note: {marginTop: 12, marginHorizontal: 3, lineHeight: 15},
});
