import {StyleSheet, TouchableOpacity, View} from 'react-native';
import React, {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager, SheetProps} from 'react-native-actions-sheet';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import {CustomBottomSheet} from '../../../ui/molecules/CustomBottomSheet';
import {PrimaryText} from '../../../ui/atoms/PrimaryText';
import {Icon} from '../../../ui/atoms/Icons';
import {LIST_SORTS, listSortPreference, type ListSort} from '../listSort';
import {useListSortLabel} from '../components/SortChip';
import {gs} from '../../../ui/globalStyles';
import {HintDisclosure} from '../../../ui/molecules/HintDisclosure';

/** "Sort by" (2.8; board a-sort): a tap applies the order and closes; the choice is kept (listSortPreference). */
export const ListSortSheet: React.FC<SheetProps<'list-sort-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const label = useListSortLabel();
  const current = listSortPreference.get();

  const choose = useCallback(
    (sort: ListSort) => {
      listSortPreference.set(sort);
      void SheetManager.hide(props.sheetId);
    },
    [props.sheetId],
  );

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: t('listSort.title'),
        showCloseButton: true,
        onClosePress: () => {
          void SheetManager.hide(props.sheetId);
        },
      }}
      gestureEnabled>
      {/* Board a-sort (canvas 2026-11-21): flat lines, a check on the chosen one, and what sorting does. */}
      <View style={[gs.px16, gs.pb20, gs.pt10]}>
        <View accessibilityRole="radiogroup">
          {LIST_SORTS.map(sort => (
            <TouchableOpacity
              key={sort}
              onPress={() => choose(sort)}
              activeOpacity={0.6}
              accessibilityRole="radio"
              accessibilityState={{checked: current === sort}}
              style={[gs.rowCenter, gs.gap12, styles.option]}>
              <PrimaryText token="body" weight="medium" style={gs.flex1}>
                {label(sort)}
              </PrimaryText>
              {current === sort ? <Icon name="check" size={18} color={colors.positive} /> : null}
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.note}>
          <HintDisclosure id="listSort.note" text={t('listSort.note')} />
        </View>
      </View>
    </CustomBottomSheet>
  );
});

const styles = StyleSheet.create({
  option: {minHeight: 52},
  note: {marginTop: 6, marginHorizontal: 3},
});
