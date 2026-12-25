/**
 * ST6 (design audit 2026-12): picking a language applies it and closes the
 * sheet; there is no second step (Save).
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {LanguagePickerSheet} from '../../../../../src/features/settings/sheets/LanguagePickerSheet';
import {renderWithTheme} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));

let hide: jest.SpyInstance;
beforeEach(() => {
  hide = jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

it('a tap on a language applies it once and closes; there is no Save', async () => {
  const onSelect = jest.fn();
  await renderWithTheme(
    <LanguagePickerSheet sheetId="language-picker-sheet" payload={{currentLanguage: 'en', onSelect}} />,
  );
  expect(screen.queryByRole('button', {name: 'common.save'})).toBeNull();
  await fireEvent.press(screen.getByRole('radio', {name: 'English'}));
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith('en');
  expect(hide).toHaveBeenCalledWith('language-picker-sheet');
});
