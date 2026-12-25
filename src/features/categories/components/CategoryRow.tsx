import React, {memo, useCallback, useMemo} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import type {SwipeableMethods} from 'react-native-gesture-handler/ReanimatedSwipeable';
import {displayCategoryName} from '../../../i18n/displayNames';
import {Row, rowCardGap} from '../../../ui/molecules/Row';
import {SwipeableRow} from '../../../ui/atoms/SwipeableRow';
import type {RowExtraAction} from '../../../ui/hooks/useRowActions';
import type {ThemeColors} from '../../../ui/hooks/useThemeColors';
import type {CategoryData, CategoryKind} from '../../../domain/types';
import type {OrderMove} from '../../../domain/categoryOrder';

type Category = CategoryData;

/** The accessibility action name of each move (stable ids) and its label. */
const MOVE_ACTION = {top: 'moveTop', up: 'moveUp', down: 'moveDown'} as const satisfies Record<OrderMove, string>;
const MOVE_LABEL = {
  top: 'categories.moveTop',
  up: 'categories.moveUp',
  down: 'categories.moveDown',
} as const satisfies Record<OrderMove, string>;

/** One category in the Categories tab: tap or swipe to edit, swipe to delete, hold for Edit, Delete, Archive and the moves (X18). */
export const CategoryRow = memo(
  ({
    category,
    colors,
    onEdit,
    onDelete,
    onArchive,
    onMove,
    isFirst,
    isLast,
    openSwipeableRef,
    tutorialSwipeRef,
  }: {
    category: Category;
    colors: ThemeColors;
    onEdit: (id: string) => void;
    /** Absent for the only income category: money in always needs one. */
    onDelete?: (id: string) => void;
    /** Archive (M14b): absent where Delete is (the only income category stays). */
    onArchive?: (id: string) => void;
    onMove: (kind: CategoryKind, id: string, move: OrderMove) => void;
    isFirst: boolean;
    isLast: boolean;
    openSwipeableRef: React.RefObject<{close: () => void} | null>;
    tutorialSwipeRef?: React.RefObject<SwipeableMethods | null>;
  }) => {
    const {t} = useTranslation();
    const name = displayCategoryName(category.name, t);

    const handleEdit = useCallback(() => {
      onEdit(String(category.id));
    }, [onEdit, category.id]);

    const handleDelete = useCallback(() => {
      onDelete?.(category.id);
    }, [onDelete, category.id]);

    // Reorder (bug sheet #15): in the long-press menu and as screen-reader actions.
    // Plain rows under Edit and Delete, as drawn (canvas a-cat-actions).
    const extraActions = useMemo<RowExtraAction[]>(() => {
      const action = (move: OrderMove): RowExtraAction => ({
        name: MOVE_ACTION[move],
        label: t(MOVE_LABEL[move]),
        onPress: () => onMove(category.kind, category.id, move),
      });
      // M14b: archive keeps the entries where they are; Delete on a used category merges.
      const archive: RowExtraAction[] = onArchive
        ? [{name: 'archive', label: t('categories.archive'), onPress: () => onArchive(category.id)}]
        : [];
      return [...archive, ...(isFirst ? [] : [action('top'), action('up')]), ...(isLast ? [] : [action('down')])];
    }, [onMove, onArchive, category.kind, category.id, isFirst, isLast, t]);

    return (
      <View style={rowCardGap}>
        <SwipeableRow
          onPress={handleEdit}
          onEdit={handleEdit}
          onDelete={onDelete ? handleDelete : undefined}
          extraActions={extraActions}
          menuTitle={name}
          accessibilityLabel={name}
          colors={colors}
          swipeRef={tutorialSwipeRef}
          openSwipeableRef={openSwipeableRef}>
          <Row
            container="card"
            gapBelow={false}
            accessible={false}
            dynamicIcon={category.icon || 'shapes'}
            tint={category.color || colors.primaryText}
            title={name}
          />
        </SwipeableRow>
      </View>
    );
  },
);
