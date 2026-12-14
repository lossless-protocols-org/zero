import {TouchableOpacity, View, StyleSheet} from 'react-native';
import React, {useCallback, useMemo, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {SheetManager, SheetProps, ScrollView} from 'react-native-actions-sheet';
import {useThemeColors} from '../hooks/useThemeColors';
import {CustomBottomSheet} from '../molecules/CustomBottomSheet';
import {PrimaryText} from '../atoms/PrimaryText';
import {PrimaryButton} from '../atoms/PrimaryButton';
import {getMonthNamesShort} from '../../platform/dateFormat';
import {gs} from '../globalStyles';
import {monthIndexOfKey, yearOfKey} from '../../domain/period';
import {monthKeyNow} from '../../pro/monthStart';
import {logRejection} from '../../platform/errorLog';

export const MonthYearPickerSheet: React.FC<SheetProps<'month-year-picker-sheet'>> = React.memo(props => {
  const {t, i18n} = useTranslation();
  const colors = useThemeColors();
  const {selectedMonth, selectedYear, availableYears, onSelect, onCustomRange} = props.payload ?? {};

  // Computed per render, not at module load: month names must follow a runtime
  // language change, and a cached "current year" goes stale on New Year's Eve.
  // getMonthNamesShort() reads dayjs's active locale, which the lint rule
  // cannot see — i18n.language is the signal that it changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const monthsShort = useMemo(() => getMonthNamesShort(), [i18n.language]);
  // The year of the month today is in (P11): on 3 January, with months starting on the 7th, still last year's December.
  const currentYear = yearOfKey(monthKeyNow());

  const [pickerYear, setPickerYear] = useState(selectedYear ?? currentYear);
  const [pickerMonthIndex, setPickerMonthIndex] = useState(selectedMonth ?? 0);

  // C14 (F49): every year from the first entry's year to this year, an empty one between them included.
  const years = yearsFrom(availableYears ?? [], currentYear);

  const isMonthDisabled = useCallback(
    (monthIndex: number) => {
      if (pickerYear < currentYear) {
        return false;
      }
      if (pickerYear > currentYear) {
        return true;
      }
      // The month today is in, as the user's month start day cuts it (P11).
      return monthIndex > monthIndexOfKey(monthKeyNow());
    },
    [pickerYear, currentYear],
  );

  // F51 (A-303, B18): a month picked in another year can be in the future once this year is chosen;
  // Done then opens the latest month there is, never the disabled one.
  // A past year disables nothing, so a disabled month is in this year or in a year after it, where
  // every month is: either way the nearest month there is is this one.
  const handleConfirm = useCallback(() => {
    if (isMonthDisabled(pickerMonthIndex)) {
      onSelect?.(monthIndexOfKey(monthKeyNow()), currentYear);
    } else {
      onSelect?.(pickerMonthIndex, pickerYear);
    }
    void SheetManager.hide(props.sheetId);
  }, [onSelect, pickerMonthIndex, pickerYear, currentYear, isMonthDisabled, props.sheetId]);

  return (
    <CustomBottomSheet
      sheetId={props.sheetId}
      header={{
        title: t('sheets.selectMonthYear'),
        showCloseButton: true,
        onClosePress: () => {
          void SheetManager.hide(props.sheetId);
        },
      }}
      gestureEnabled>
      <View style={[gs.px16, gs.pb10, gs.pt5]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={gs.mb15}>
          <View style={[gs.rowCenter, gs.gap6]}>
            {years.map(year => (
              <TouchableOpacity
                key={year}
                onPress={() => {
                  setPickerYear(year);
                  // The picked month snaps back to this month when it would be in the future (F51).
                  const latest = monthIndexOfKey(monthKeyNow());
                  if (year === currentYear && pickerMonthIndex > latest) {
                    setPickerMonthIndex(latest);
                  }
                }}
                accessibilityRole="button"
                accessibilityState={{selected: year === pickerYear}}>
                <View
                  style={[
                    gs.px12,
                    gs.py8,
                    gs.minH48,
                    gs.rounded8,
                    {
                      backgroundColor: year === pickerYear ? colors.positiveFill : colors.controlFill,
                    },
                  ]}>
                  <PrimaryText
                    token="meta"
                    weight={year === pickerYear ? 'semibold' : 'regular'}
                    color={year === pickerYear ? colors.onPositiveFill : colors.primaryText}
                    variant="number">
                    {year}
                  </PrimaryText>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        <View style={[gs.row, gs.wrap, gs.gap8, gs.mb15]}>
          {monthsShort.map((month, index) => {
            const isActive = index === pickerMonthIndex;
            const disabled = isMonthDisabled(index);

            return (
              <TouchableOpacity
                key={month}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityState={{selected: isActive, disabled}}
                accessibilityLabel={month}
                onPress={() => setPickerMonthIndex(index)}
                style={[
                  // 48 to touch: the cells wrap with an 8 gap, so the box is the target, not a slop.
                  gs.minH48,
                  gs.rounded8,
                  gs.center,
                  styles.cell,
                  disabled ? gs.dimmed : undefined,
                  {backgroundColor: isActive ? colors.positiveFill : colors.controlFill},
                ]}>
                <PrimaryText
                  token="meta"
                  weight={isActive ? 'semibold' : 'regular'}
                  color={isActive ? colors.onPositiveFill : colors.primaryText}>
                  {month}
                </PrimaryText>
              </TouchableOpacity>
            );
          })}
        </View>

        <PrimaryButton onPress={handleConfirm} colors={colors} buttonTitle={t('common.done')} />
        {onCustomRange ? (
          <View style={gs.mt10}>
            <PrimaryButton
              onPress={() => {
                // N-68: the range sheet opens once this one's Modal is gone (I-038, as BudgetSheet).
                logRejection(SheetManager.hide(props.sheetId).then(() => onCustomRange()));
              }}
              colors={colors}
              buttonTitle={t('reports.rangeOpen')}
              variant="outline"
              icon="calendar"
            />
          </View>
        ) : null}
      </View>
    </CustomBottomSheet>
  );
});

/**
 * The years from the earliest given (or this year) to this year, one each. None after this year
 * (N-69): every month of a later year is disabled, so an entry dated ahead gave a chip that led nowhere.
 */
const yearsFrom = (withEntries: readonly number[], currentYear: number): number[] => {
  const first = Math.min(currentYear, ...withEntries);
  return Array.from({length: currentYear - first + 1}, (_, index) => first + index);
};

const styles = StyleSheet.create({
  cell: {width: '22.5%'},
});
