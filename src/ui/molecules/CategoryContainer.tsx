import {TouchableOpacity, View} from 'react-native';
import React from 'react';
import {Icon} from '../atoms/Icons';
import {PrimaryText} from '../atoms/PrimaryText';
import type {ThemeColors} from '../hooks/useThemeColors';
import type {CategoryChoice} from '../../domain/types';
import {gs} from '../globalStyles';
import {useTranslation} from 'react-i18next';
import {useLargeText} from '../hooks/useLargeText';
import {displayCategoryName} from '../../i18n/displayNames';

/** A chip: a saved category (with its id) or a choice not saved yet (onboarding, the defaults list). */
type Category = CategoryChoice & {id?: string};

interface CategoryContainerProps {
  categories: Array<Category>;
  toggleCategorySelection(category: Category): void;
  colors: ThemeColors;
  selectedCategories: Array<Category>;
  /** One line (inside a horizontal scroll) instead of wrapping. */
  nowrap?: boolean;
  /** One more chip after the categories, in the same row (CategoryQuickPick's "More"). */
  trailing?: React.ReactNode;
  /** A chip's words and spoken label instead of its name alone ("Food · ₹3,000", B9). */
  wordsOf?: (category: Category) => {text: string; label: string} | undefined;
}

export const CategoryContainer: React.FC<CategoryContainerProps> = React.memo(
  ({categories, colors, toggleCategorySelection, selectedCategories, nowrap = false, trailing, wordsOf}) => {
    const {t} = useTranslation();
    const largeText = useLargeText();
    const chosen = selectedCategories[0];
    return (
      <View style={nowrap ? gs.row : [gs.row, gs.wrap]}>
        {categories.map(category => {
          // Saved categories match by id; a choice not saved yet has only its name.
          const isSelected =
            category.id !== undefined && chosen?.id !== undefined
              ? category.id === chosen.id
              : category?.name === chosen?.name;
          const name = displayCategoryName(category.name, t);
          const words = wordsOf?.(category);

          return (
            <TouchableOpacity
              key={category.id ?? category.name}
              onPress={() => toggleCategorySelection(category)}
              accessibilityRole="button"
              accessibilityState={{selected: isSelected}}
              accessibilityLabel={words?.label ?? name}
              style={largeText && !nowrap ? gs.maxWFull : undefined}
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
                  gs.gap6,
                  {backgroundColor: isSelected ? colors.primaryText : colors.secondaryAccent},
                ]}>
                {!!category.icon && (
                  <Icon
                    dynamicName={category.icon}
                    size={16}
                    color={isSelected ? colors.onInk : category.color || colors.secondaryText}
                  />
                )}
                {/* Names can now be 40 characters: cap the chip so one long
                    name cannot push the row off-screen. At large text (I-455, F78) the cap cut
                    "Utilities" to "Utilit…" with the row half free: there the chip takes up to the
                    whole row and its name wraps at a space instead (the text is never shrunk). */}
                <PrimaryText
                  token="meta"
                  weight={isSelected ? 'semibold' : 'regular'}
                  numberOfLines={largeText && !nowrap ? undefined : 1}
                  style={largeText && !nowrap ? gs.flexShrink : gs.maxW220}
                  color={isSelected ? colors.onInk : colors.primaryText}>
                  {words?.text ?? name}
                </PrimaryText>
              </View>
            </TouchableOpacity>
          );
        })}
        {trailing}
      </View>
    );
  },
);
