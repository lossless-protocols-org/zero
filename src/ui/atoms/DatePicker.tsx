import {Keyboard, Platform, TouchableOpacity, View} from 'react-native';
import React, {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {Icon} from './Icons';
import {PrimaryText} from './PrimaryText';
import {formatDate} from '../../domain/dates';
import {formatDisplayDate} from '../../platform/dateFormat';
import DateTimePicker, {DateTimePickerEvent} from '@react-native-community/datetimepicker';
import {useThemeColors} from '../hooks/useThemeColors';
import {SheetManager} from 'react-native-actions-sheet';
import {gs} from '../globalStyles';

interface DatePickerProps {
  createdAt: string;
  showDatePicker: boolean;
  setCreatedAt: (value: string) => void;
  setShowDatePicker: (value: boolean) => void;
  label?: string;
  minDate?: Date;
  maxDate?: Date;
  /** No space under the field: the caller sets what follows it (the custom range's day count). */
  flush?: boolean;
  /** Shown in place of the date while no day is kept (a balance "From the start"); picking a day replaces it. */
  shownText?: string;
}

export const DatePicker: React.FC<DatePickerProps> = React.memo(
  ({setShowDatePicker, createdAt, showDatePicker, setCreatedAt, label, minDate, maxDate, flush = false, shownText}) => {
    const colors = useThemeColors();
    const {t} = useTranslation();

    const handleDateChange = useCallback(
      (_event: DateTimePickerEvent, selectedDate?: Date) => {
        setShowDatePicker(false);
        if (selectedDate) {
          const formattedDateValue = formatDate(selectedDate, 'YYYY-MM-DDTHH:mm:ss');
          setCreatedAt(formattedDateValue);
        }
      },
      [setCreatedAt, setShowDatePicker],
    );

    const handleOpenDatePicker = useCallback(() => {
      Keyboard.dismiss();

      if (Platform.OS === 'ios') {
        void SheetManager.show('date-picker-sheet', {
          payload: {
            selectedDate: createdAt,
            minDate,
            maxDate,
            onSelect: (date: Date) => {
              const formattedDateValue = formatDate(date, 'YYYY-MM-DDTHH:mm:ss');
              setCreatedAt(formattedDateValue);
            },
          },
        });
      } else {
        setShowDatePicker(true);
      }
    }, [createdAt, setCreatedAt, setShowDatePicker, minDate, maxDate]);

    return (
      <View style={flush ? undefined : gs.mb15}>
        {label && (
          <PrimaryText size={12} color={colors.secondaryText} style={gs.mb5}>
            {label}
          </PrimaryText>
        )}
        <TouchableOpacity
          onPress={handleOpenDatePicker}
          accessibilityRole="button"
          // The field's name and its date as one phrase: the icon says nothing, and the
          // label above is a separate element a screen reader may never pair with it.
          accessibilityLabel={t('common.fieldValue', {
            field: label ?? t('common.date'),
            value: shownText ?? formatDisplayDate(createdAt, 'date'),
          })}
          activeOpacity={0.7}
          style={[gs.minH48, gs.rounded12, gs.px14, gs.rowCenter, gs.gap8, {backgroundColor: colors.secondaryAccent}]}>
          <Icon name="calendar" size={18} color={colors.secondaryText} />
          <PrimaryText size={14}>{shownText ?? formatDisplayDate(createdAt, 'date')}</PrimaryText>
        </TouchableOpacity>

        {Platform.OS === 'android' && showDatePicker && (
          <DateTimePicker
            value={new Date(createdAt)}
            mode="date"
            is24Hour={false}
            // Spinner on Android too: iOS already scrolls, and the one review
            // that mentioned the date field asked for exactly that feel.
            display="spinner"
            onChange={handleDateChange}
            minimumDate={minDate}
            maximumDate={maxDate}
          />
        )}
      </View>
    );
  },
);
