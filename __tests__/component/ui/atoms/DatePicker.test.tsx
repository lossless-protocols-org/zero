/**
 * F9 (design audit 2026-12): Android's date dialog is the native spinner (a
 * review asked for that feel; kept), drawn in the app's theme: its buttons
 * in the app's ink, not the system accent. The dialog's surface follows the
 * app's light or dark through `SpinnerDatePickerDialog` in res/values*
 * (device check, final pass).
 */
import React from 'react';
import {Platform, StyleSheet, type StyleProp, type TextStyle} from 'react-native';
import {screen} from '@testing-library/react-native';
import {DatePicker} from '../../../../src/ui/atoms/DatePicker';
import {renderWithTheme, themeColors} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('@react-native-community/datetimepicker', () => {
  const {View} = require('react-native');
  return {__esModule: true, default: (props: object) => <View testID="native-date-picker" {...props} />};
});

afterEach(() => jest.restoreAllMocks());

it('Android: the spinner, with Cancel and OK in the app ink', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const colors = await themeColors();
  await renderWithTheme(
    <DatePicker
      createdAt="2026-12-05T10:00:00"
      showDatePicker
      setCreatedAt={jest.fn()}
      setShowDatePicker={jest.fn()}
      label="Date"
    />,
  );
  const picker = screen.getByTestId('native-date-picker');
  expect(picker.props['display']).toBe('spinner');
  expect(picker.props['positiveButton']).toEqual({textColor: colors.primaryText});
  expect(picker.props['negativeButton']).toEqual({textColor: colors.primaryText});
});

// I-454 (RNG-019, F78): at the largest text "10 Nov 2026" ran past its field and lost its last "6"
// (the frame clips). The date may shrink to the field's width and wraps at a space; never smaller text.
it('lets the date wrap inside its field rather than run past its edge', async () => {
  await renderWithTheme(
    <DatePicker
      createdAt="2026-11-10T09:00:00"
      showDatePicker={false}
      setCreatedAt={jest.fn()}
      setShowDatePicker={jest.fn()}
      label="From"
      flush
    />,
  );
  const date = screen.getByText(/2026/);
  expect(date.props['numberOfLines']).toBeUndefined();
  expect(StyleSheet.flatten(date.props['style'] as StyleProp<TextStyle>)?.flexShrink).toBe(1); // a host Text style
});

// ADD-030 (A4 guard): opening the picker and pressing OK on the same day (Android's spinner returns its
// own time of day, or snaps back from past the max date) asked "Discard changes?" on Back: the field's
// stamp changed though its day did not. The picker sets a day; the field keeps its own time.
describe('picking a day', () => {
  const pickOnAndroid = async (createdAt: string, picked: Date) => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const setCreatedAt = jest.fn();
    await renderWithTheme(
      <DatePicker createdAt={createdAt} showDatePicker setCreatedAt={setCreatedAt} setShowDatePicker={jest.fn()} />,
    );
    const onChange = screen.getByTestId('native-date-picker').props['onChange'] as (
      event: {type: string},
      date?: Date,
    ) => void; // the native picker's change handler, as DatePicker hands it over
    onChange({type: 'set'}, picked);
    return setCreatedAt;
  };

  it('changes nothing when OK keeps the same day, whatever time the picker returns', async () => {
    const setCreatedAt = await pickOnAndroid('2026-12-09T10:15:30', new Date(2026, 11, 9, 23, 59, 59));
    expect(setCreatedAt).not.toHaveBeenCalled();
  });

  it('moves to the picked day and keeps the field’s own time', async () => {
    const setCreatedAt = await pickOnAndroid('2026-12-09T10:15:30', new Date(2026, 11, 5, 23, 59, 59));
    expect(setCreatedAt).toHaveBeenCalledWith('2026-12-05T10:15:30');
  });
});
