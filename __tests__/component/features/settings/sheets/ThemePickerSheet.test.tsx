/**
 * ST6 (design audit 2026-12): picking a theme applies it and closes the
 * sheet; there is no second step (Save). The current theme is the checked row.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {ThemePickerSheet} from '../../../../../src/features/settings/sheets/ThemePickerSheet';
import {renderWithTheme} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));

let hide: jest.SpyInstance;
beforeEach(() => {
  hide = jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

it('a tap on a theme applies it once and closes; there is no Save', async () => {
  const onSelect = jest.fn();
  await renderWithTheme(<ThemePickerSheet sheetId="theme-picker-sheet" payload={{currentTheme: 'system', onSelect}} />);
  expect(screen.getByRole('radio', {name: 'settings.themeSystem'}).props['accessibilityState']).toEqual(
    expect.objectContaining({checked: true}),
  );
  expect(screen.queryByRole('button', {name: 'common.save'})).toBeNull();
  await fireEvent.press(screen.getByRole('radio', {name: 'settings.themeDark'}));
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith('dark');
  expect(hide).toHaveBeenCalledWith('theme-picker-sheet');
});
