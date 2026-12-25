import {Keyboard, Platform, View} from 'react-native';
import React, {useCallback} from 'react';
import {useTranslation} from 'react-i18next';
import {Icon} from './Icons';
import {PrimaryText} from './PrimaryText';
import {FieldFrame} from './FieldFrame';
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

    /**
     * ADD-030 (A4): the picker sets a day; the field keeps its own time of day. Android's spinner
     * returned its own time (or snapped back from past the max date), so OK on the same day changed
     * the stamp and Back asked "Discard changes?" with nothing changed. The same day sets nothing.
     */
    const pickDay = useCallback(
      (picked: Date) => {
        const ownTime = /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2}:\d{2})/.exec(createdAt)?.[1] ?? formatDate(picked, 'HH:mm:ss');
        const next = `${formatDate(picked, 'YYYY-MM-DD')}T${ownTime}`;
        if (next !== createdAt) {
          setCreatedAt(next);
        }
      },
      [createdAt, setCreatedAt],
    );

    const handleDateChange = useCallback(
      (_event: DateTimePickerEvent, selectedDate?: Date) => {
        setShowDatePicker(false);
        if (selectedDate) {
          pickDay(selectedDate);
        }
      },
      [pickDay, setShowDatePicker],
    );

    const handleOpenDatePicker = useCallback(() => {
      Keyboard.dismiss();

      if (Platform.OS === 'ios') {
        void SheetManager.show('date-picker-sheet', {
          payload: {
            selectedDate: createdAt,
            minDate,
            maxDate,
            onSelect: pickDay,
          },
        });
      } else {
        setShowDatePicker(true);
      }
    }, [createdAt, pickDay, setShowDatePicker, minDate, maxDate]);

    return (
      <View style={flush ? undefined : gs.mb15}>
        {/* X9: the value in the field frame, bordered like every field; the whole box is the target. */}
        <FieldFrame
          label={label}
          focused={false}
          leading={<Icon name="calendar" size={18} color={colors.secondaryText} />}
          button={{
            onPress: handleOpenDatePicker,
            // The field's name and its date as one phrase: the icon says nothing, and the
            // label above is a separate element a screen reader may never pair with it.
            accessibilityLabel: t('common.fieldValue', {
              field: label ?? t('common.date'),
              value: shownText ?? formatDisplayDate(createdAt, 'date'),
            }),
          }}>
          {/* I-454 (RNG-019): in a row the date kept its one-line width and ran past the frame's clip
              at large text ("10 Nov 202"); it shrinks to the field and wraps at a space instead. */}
          <PrimaryText token="body" style={gs.flexShrink}>
            {shownText ?? formatDisplayDate(createdAt, 'date')}
          </PrimaryText>
        </FieldFrame>

        {Platform.OS === 'android' && showDatePicker && (
          <DateTimePicker
            value={new Date(createdAt)}
            mode="date"
            is24Hour={false}
            // Spinner on Android too: iOS already scrolls, and the one review
            // that mentioned the date field asked for exactly that feel.
            display="spinner"
            // F9: the dialog in the app's theme. Its buttons in the app ink (not the system accent);
            // its surface is SpinnerDatePickerDialog in res/values and values-night, which follow
            // the app's own light or dark (X4).
            positiveButton={{textColor: colors.primaryText}}
            negativeButton={{textColor: colors.primaryText}}
            onChange={handleDateChange}
            minimumDate={minDate}
            maximumDate={maxDate}
          />
        )}
      </View>
    );
  },
);
