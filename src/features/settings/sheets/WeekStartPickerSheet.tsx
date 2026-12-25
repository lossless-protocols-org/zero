import {View} from 'react-native';
import React from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager, SheetProps} from 'react-native-actions-sheet';
import {CustomBottomSheet} from '../../../ui/molecules/CustomBottomSheet';
import {getWeekdayNames} from '../../../platform/dateFormat';
import {WEEK_START_NAME_INDEX, type WeekStartDay} from '../../../platform/weekStart';
import {gs} from '../../../ui/globalStyles';
import {RadioRow} from '../../../ui/molecules/RadioRow';

const OPTIONS: WeekStartDay[] = ['saturday', 'sunday', 'monday'];

/** Localized full weekday name for an option, straight from dayjs. */
const optionLabel = (option: WeekStartDay): string => {
  const names = getWeekdayNames(); // Sunday-first
  return names[WEEK_START_NAME_INDEX[option]] ?? option;
};

/** ST6 (design audit 2026-12): a tap on a day applies it and closes the sheet; no Save. */
export const WeekStartPickerSheet: React.FC<SheetProps<'week-start-picker-sheet'>> = React.memo(props => {
  const {t} = useTranslation();
  const current = props.payload?.current ?? 'sunday';
  const close = () => {
    void SheetManager.hide(props.sheetId);
  };

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{title: t('sheets.selectWeekStart'), showCloseButton: true, onClosePress: close}}
      gestureEnabled>
      <View style={[gs.pb10, gs.pt5]} accessibilityRole="radiogroup">
        {OPTIONS.map(option => (
          <RadioRow
            key={option}
            title={optionLabel(option)}
            selected={current === option}
            onSelect={() => {
              props.payload?.onSelect?.(option);
              close();
            }}
          />
        ))}
      </View>
    </CustomBottomSheet>
  );
});
