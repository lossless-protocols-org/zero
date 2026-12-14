import {StyleSheet, TouchableOpacity, View, useWindowDimensions} from 'react-native';
import React, {useCallback, memo} from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../ui/atoms/PrimaryView';
import {FormScroll} from '../../../ui/atoms/FormScroll';
import {AppBar} from '../../../ui/molecules/AppBar';
import {STACK_FROM} from '../../../ui/molecules/Row';
import {HintDisclosure} from '../../../ui/molecules/HintDisclosure';
import {CustomInput} from '../../../ui/atoms/CustomInput';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Icon} from '../../../ui/atoms/Icons';
import {PrimaryButton} from '../../../ui/atoms/PrimaryButton';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {goBack} from '../../../platform/navigationUtils';
import {displayCategoryName} from '../../../i18n/displayNames';
import {SheetManager} from 'react-native-actions-sheet';
import {logRejection} from '../../../platform/errorLog';
import {MIN_TOUCH, gs} from '../../../ui/globalStyles';
import {useCategoryForm, type EditedCategory} from '../hooks/useCategoryForm';
import type {CategoryChoice, CategoryKind} from '../../../domain/types';
import {useDiscardGuard} from '../../../ui/hooks/useDiscardGuard';

interface CategoryEntryProps {
  /** The category being edited; absent when adding one. */
  editing?: EditedCategory;
  /** What a new category is for; an edit keeps its own kind. */
  kind?: CategoryKind;
}

const CategoryEntryComponent: React.FC<CategoryEntryProps> = ({editing, kind = 'expense'}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const stackTiles = useWindowDimensions().fontScale >= STACK_FROM;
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
    nameSchema,
  } = useCategoryForm(editing, kind);
  // F143 (A4): Back asks before dropping a change (a picked suggestion counts as one)
  useDiscardGuard([categoryName, selectedIcon, selectedColor, [...selectedCategoryNames]]);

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
          // F77 (A-035): 36 drawn in a 48 box, the box the target (a slop is not measured). The 6 above
          // and below replace the chip's 8 bottom margin.
          style={[gs.mr8, gs.maxWFull, styles.chipBox]}
          accessibilityRole="button"
          accessibilityState={{selected: isSelected}}
          accessibilityLabel={displayCategoryName(category.name, t)}>
          <View
            style={[
              styles.chip,
              gs.px14,
              gs.rounded12,
              gs.rowCenter,
              gs.gap6,
              {backgroundColor: isSelected ? colors.primaryText : colors.containerColor},
            ]}>
            {category.icon ? (
              <Icon dynamicName={category.icon} size={16} color={isSelected ? colors.onInk : colors.primaryText} />
            ) : null}
            <PrimaryText
              token="meta"
              weight={isSelected ? 'semibold' : 'regular'}
              // F78: no one-line cap; at the largest text 'Insurance' read 'Insura'. The chip grows instead.
              // E-11: bounded by the row, not by 220 pt, which split a long name inside a word.
              style={gs.flexShrink}
              color={isSelected ? colors.onInk : colors.primaryText}>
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
      <AppBar
        variant="form"
        title={
          editing
            ? t('category.editTitle')
            : formKind === 'income'
              ? t('category.addIncomeTitle')
              : t('category.addTitle')
        }
        leading="back"
        onLeading={goBack}
      />
      <FormScroll
        footer={
          <PrimaryButton
            onPress={() => logRejection(save())}
            colors={colors}
            buttonTitle={editing ? t('common.update') : t('common.add')}
            // A duplicate typed name blocks saving even when chips are picked:
            // otherwise the chips would save and the typed name silently would not.
            disabled={isDuplicate || (!isValid && selectedCategories.length === 0)}
          />
        }>
        <View>
          <CustomInput
            colors={colors}
            input={categoryName}
            setInput={setCategoryName}
            placeholder={t(formKind === 'income' ? 'category.incomeNamePlaceholder' : 'category.namePlaceholder')}
            label={t('category.nameLabel')}
            schema={nameSchema}
            externalError={isDuplicate ? t('validation.duplicateCategory') : undefined}
          />

          <PrimaryText token="meta" color={colors.secondaryText} style={styles.label}>
            {t('category.appearanceLabel')}
          </PrimaryText>
          {/* From 2× the tiles stack, as rows do: side by side "Icon" broke as "Ico|n" (E-11, W11 iOS). */}
          <View testID="appearance-tiles" style={[stackTiles ? styles.tilesStacked : gs.row, gs.gap8]}>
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
                // Stacked, each tile is as tall as its words: flex 1 in a column could squeeze it.
                stackTiles ? null : gs.flex1,
                {backgroundColor: colors.secondaryAccent},
              ]}>
              <View style={[gs.size32, gs.roundedFull, gs.center, {backgroundColor: colors.containerColor}]}>
                {/* An icon is always shown (shapes until one is picked), so the action is always "Change" (CAT-3). */}
                <Icon dynamicName={selectedIcon ?? 'shapes'} size={16} color={colors.primaryText} />
              </View>
              <View style={gs.flex1}>
                <PrimaryText token="meta" color={colors.secondaryText}>
                  {t('category.iconLabel')}
                </PrimaryText>
                <PrimaryText token="meta" weight="medium">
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
                // Stacked, each tile is as tall as its words: flex 1 in a column could squeeze it.
                stackTiles ? null : gs.flex1,
                {backgroundColor: colors.secondaryAccent},
              ]}>
              <View
                style={[gs.size32, gs.roundedFull, gs.center, {backgroundColor: selectedColor ?? colors.positiveFill}]}
              />
              <View style={gs.flex1}>
                <PrimaryText token="meta" color={colors.secondaryText}>
                  {t('category.colorLabel')}
                </PrimaryText>
                <PrimaryText token="meta" weight="medium">
                  {t('common.change')}
                </PrimaryText>
              </View>
            </TouchableOpacity>
          </View>

          {filteredCategories.length !== 0 && !editing ? (
            <>
              <PrimaryText token="meta" color={colors.secondaryText} style={[gs.textCenter, styles.defaultsLine]}>
                {t('category.orPickFromDefaults')}
              </PrimaryText>
              {/* Wrapped, not a non-scrolling horizontal list: ten chips in one
                row overflowed narrow phones and the last ones could not be
                reached at all (bug sheet #12). */}
              <View style={[gs.row, gs.wrap]}>{filteredCategories.map(renderDefaultCategoryItem)}</View>
            </>
          ) : null}

          {/* C6 (D-J): what a category is, in plain words; it teaches, then steps behind an (i). */}
          <View style={styles.note}>
            <HintDisclosure id="category.whatItIs" text={t('category.whatItIsPlain')} />
          </View>
        </View>
      </FormScroll>
    </PrimaryView>
  );
};

export const CategoryEntry = memo(CategoryEntryComponent);

// As drawn (canvas a-cat-add).
const styles = StyleSheet.create({
  tilesStacked: {flexDirection: 'column'},
  label: {marginTop: 4, marginBottom: 6},
  defaultsLine: {marginTop: 18, marginBottom: 12, lineHeight: 15},
  // Drawn 36 tall at normal sizes; a minimum, so the chip grows with the text (F78).
  chip: {minHeight: 36, paddingVertical: 6},
  chipBox: {minHeight: MIN_TOUCH, justifyContent: 'center'},
  note: {marginTop: 12, marginHorizontal: 3},
});
