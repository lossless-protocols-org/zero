import {StyleSheet, TouchableOpacity, View} from 'react-native';
import React, {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager, SheetProps} from 'react-native-actions-sheet';
import {useThemeColors} from '../hooks/useThemeColors';
import {CustomBottomSheet} from '../molecules/CustomBottomSheet';
import {PrimaryText} from '../atoms/PrimaryText';
import {Icon} from '../atoms/Icons';
import type {IconName} from '../atoms/IconRegistry';
import {gs} from '../globalStyles';
import {logRejection} from '../../platform/errorLog';

/**
 * Edit / Delete for a list row when swipe actions are turned off (Settings),
 * plus the row's extra actions (Got money back, Move up…). Opened by a
 * long-press on the row; the swipe gesture no longer exists in that mode, so
 * this is the only visible path to these operations.
 */
export const RowActionsSheet: React.FC<SheetProps<'row-actions-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const {
    title,
    onEdit,
    onDelete,
    editLabel,
    deleteLabel,
    extraActions,
    editIcon = 'pencil',
    deleteIcon = 'trash-2',
    deleteRemoves = true,
  } = props.payload ?? {};

  const run = useCallback(
    (action?: () => void) => {
      // N-02: the action (a dialog, a navigation) starts once the sheet's Modal is gone, not on a
      // timer: on iOS one started while it was still going away froze the app (I-038, as BudgetSheet).
      logRejection(SheetManager.hide(props.sheetId).then(() => action?.()));
    },
    [props.sheetId],
  );

  // As drawn (canvas a-rowactions, a-cat-actions): Edit, Delete, then the row's own actions;
  // flat rows, an 18 dp icon where the action has one. R6: a Delete that removes data is `danger`.
  const options: Array<{name: string; label: string; icon?: IconName; onPress?: () => void; danger?: boolean}> = [
    ...(onEdit ? [{name: 'edit', label: editLabel ?? t('common.edit'), icon: editIcon, onPress: onEdit}] : []),
    ...(onDelete
      ? [
          {
            name: 'delete',
            label: deleteLabel ?? t('common.delete'),
            icon: deleteIcon,
            onPress: onDelete,
            danger: deleteRemoves,
          },
        ]
      : []),
    ...(extraActions ?? []),
  ];

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: title ?? '',
        showCloseButton: true,
        onClosePress: () => {
          void SheetManager.hide(props.sheetId);
        },
      }}
      gestureEnabled>
      <View style={[gs.px16, gs.pt10, gs.pb10]}>
        {options.map(option => (
          <TouchableOpacity
            key={option.name}
            onPress={() => run(option.onPress)}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            style={[gs.rowCenter, gs.gap12, styles.option]}>
            {option.icon ? (
              <Icon name={option.icon} size={18} color={option.danger ? colors.danger : colors.primaryText} />
            ) : null}
            <PrimaryText
              token="body"
              weight="medium"
              color={option.danger ? colors.danger : colors.primaryText}
              style={gs.flex1}>
              {option.label}
            </PrimaryText>
          </TouchableOpacity>
        ))}
      </View>
    </CustomBottomSheet>
  );
});

const styles = StyleSheet.create({
  // N82: the shared Row height (Row.regular).
  option: {minHeight: 56},
});
