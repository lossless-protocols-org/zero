import React, {useState} from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryText} from '../atoms/PrimaryText';
import {useThemeColors} from '../hooks/useThemeColors';
import type {CategoryData} from '../../domain/types';
import {gs} from '../globalStyles';
import {CategoryContainer} from './CategoryContainer';

/** How many categories show before "More" (D-G: five recent, then More). */
const QUICK_COUNT = 5;

interface CategoryQuickPickProps {
  /** The categories to offer, most used first (categoryService.rankQuickCategories). */
  categories: readonly CategoryData[];
  /** The one chosen, if any; always shown, even when it is not among the first five. */
  selected: CategoryData | undefined;
  onSelect: (category: CategoryData) => void;
}

/**
 * The few categories a person uses most, then "More" (design audit 2026-12,
 * D-G; P5-F1, P5-J1, later CU8). Add spent had every category as a grid
 * below the date, account and repeat, so in Pro the chips sat under the
 * fold. Five chips, most used first, and "More" opens the whole list in
 * place (there is no category sheet; the list is the same chips). A chosen
 * category outside the five (from history, an edit, one just made) takes
 * the fifth place, so the choice is always in sight. Presentational: the
 * ranking is the caller's (ui does not read data).
 */
export const CategoryQuickPick: React.FC<CategoryQuickPickProps> = ({categories, selected, onSelect}) => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const [expanded, setExpanded] = useState(false);
  const folds = categories.length > QUICK_COUNT;

  const first = categories.slice(0, QUICK_COUNT);
  const shown =
    expanded || !folds
      ? categories
      : selected && !first.some(category => category.id === selected.id)
        ? [...first.slice(0, QUICK_COUNT - 1), selected]
        : first;

  const toggle = folds ? (
    <TouchableOpacity
      onPress={() => setExpanded(was => !was)}
      accessibilityRole="button"
      accessibilityState={{expanded}}
      accessibilityLabel={expanded ? t('transaction.fewerCategories') : t('transaction.moreCategories')}
      activeOpacity={0.7}>
      <View
        style={[
          gs.py8,
          gs.minTouch,
          gs.px14,
          gs.mr8,
          gs.mb8,
          gs.rounded12,
          gs.rowCenter,
          styles.toggle,
          {borderColor: colors.inputBorder},
        ]}>
        <PrimaryText token="meta" weight="medium" color={colors.secondaryText}>
          {expanded ? t('transaction.fewerCategories') : t('transaction.moreCategories')}
        </PrimaryText>
      </View>
    </TouchableOpacity>
  ) : null;

  return (
    <CategoryContainer
      categories={[...shown]}
      colors={colors}
      // The chip hands back its own entry; find the saved category it came from by id.
      toggleCategorySelection={category => {
        const match = categories.find(c => c.id === category.id);
        if (match) {
          onSelect(match);
        }
      }}
      selectedCategories={selected ? [selected] : []}
      trailing={toggle}
    />
  );
};

const styles = StyleSheet.create({
  toggle: {borderWidth: 1},
});
