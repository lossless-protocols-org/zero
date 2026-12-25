/**
 * CustomBottomSheet's header is AppBar's sheet variant (design audit
 * 2026-12, P4-H12; B5 build spec §1): one change for all 18 sheets. The
 * title at 17, a header; the close a 48 IconButton named Close with no filled
 * circle (X5). The native sheet cannot open under jest, so the library is
 * stood in by a view that draws the header it is given and the children.
 */
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {CustomBottomSheet} from '../../../../src/ui/molecules/CustomBottomSheet';
import {renderWithTheme} from '../../../harness/render';
import {getAnySheetShown} from '../../../../src/ui/hooks/useSheetShown';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('react-native-actions-sheet', () => {
  const {View: MockView} = require('react-native');
  const MockSheet = ({
    CustomHeaderComponent,
    children,
    onOpen,
    onClose,
    onChange,
    onBeforeClose,
  }: {
    CustomHeaderComponent?: unknown;
    children?: unknown;
    onOpen?: () => void;
    onClose?: () => void;
    onChange?: (position: number) => void;
    onBeforeClose?: () => void;
  }) => (
    // The library's open, close and position report, kept as props the suite can call.
    <MockView testID="mock-sheet" onOpen={onOpen} onClose={onClose} onChange={onChange} onBeforeClose={onBeforeClose}>
      {/* The sheet passes a rendered header element (or null / undefined) and its children: both are nodes. */}
      {CustomHeaderComponent as React.ReactNode}
      {children as React.ReactNode}
    </MockView>
  );
  return {__esModule: true, default: MockSheet, SheetManager: {hide: jest.fn(() => Promise.resolve())}};
});

it('draws its title as the sheet bar: a header at 17, 56 high', async () => {
  await renderWithTheme(
    <CustomBottomSheet sheetId="theme-sheet" header={{title: 'Theme', showCloseButton: true}}>
      <Text>Dark</Text>
    </CustomBottomSheet>,
  );
  const title = screen.getByRole('header', {name: 'Theme'});
  expect(StyleSheet.flatten(title.props['style'])).toMatchObject({fontSize: 17});
  expect(StyleSheet.flatten(screen.getByTestId('app-bar').props['style'])).toMatchObject({height: 56});
  expect(screen.getByText('Dark')).toBeOnTheScreen();
});

it('closes by a 48 IconButton named Close: the caller’s close, else it hides itself', async () => {
  const onClosePress = jest.fn();
  const shown = await renderWithTheme(
    <CustomBottomSheet sheetId="theme-sheet" header={{title: 'Theme', showCloseButton: true, onClosePress}}>
      <View />
    </CustomBottomSheet>,
  );
  const close = screen.getByRole('button', {name: 'common.close'});
  expect(StyleSheet.flatten(close.props['style'])).toMatchObject({width: 48, height: 48});
  expect(StyleSheet.flatten(close.props['style']).backgroundColor).toBeUndefined();
  await fireEvent.press(close);
  expect(onClosePress).toHaveBeenCalledTimes(1);

  await shown.rerender(
    <CustomBottomSheet sheetId="theme-sheet" header={{title: 'Theme', showCloseButton: true}}>
      <View />
    </CustomBottomSheet>,
  );
  await fireEvent.press(screen.getByRole('button', {name: 'common.close'}));
  expect(SheetManager.hide).toHaveBeenCalledWith('theme-sheet');
});

it('has no close unless asked, and no bar at all with header null', async () => {
  const shown = await renderWithTheme(
    <CustomBottomSheet sheetId="s" header={{title: 'Sort'}}>
      <View />
    </CustomBottomSheet>,
  );
  expect(screen.queryByRole('button', {name: 'common.close'})).toBeNull();
  await shown.rerender(
    <CustomBottomSheet sheetId="s" header={null}>
      <View />
    </CustomBottomSheet>,
  );
  expect(screen.queryByTestId('app-bar')).toBeNull();
});

// G-08: what zero says unasked (ProAnnouncements) waits while a sheet is up, because on iOS the app's
// dialog cannot be presented over a sheet's Modal. The library's onClose comes once that Modal is gone.
it('says it is up from its open until its Modal has gone, and runs the caller’s own open and close', async () => {
  const onOpen = jest.fn();
  const onClose = jest.fn();
  await renderWithTheme(
    <CustomBottomSheet sheetId="theme-sheet" onOpen={onOpen} onClose={onClose}>
      <View />
    </CustomBottomSheet>,
  );
  const sheet = screen.getByTestId('mock-sheet');
  expect(getAnySheetShown()).toBe(false);
  await act(async () => sheet.props['onOpen']());
  expect(getAnySheetShown()).toBe(true);
  await act(async () => sheet.props['onClose']());
  expect(getAnySheetShown()).toBe(false);
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('hands the sheet’s position to a sheet that asks for it (S-004: 100 is the sheet at rest)', async () => {
  const onPositionChange = jest.fn();
  await renderWithTheme(
    <CustomBottomSheet sheetId="budget-sheet" header={{title: 'Budget'}} onPositionChange={onPositionChange}>
      <View />
    </CustomBottomSheet>,
  );
  await fireEvent(screen.getByTestId('mock-sheet'), 'change', 100);
  expect(onPositionChange).toHaveBeenCalledWith(100);
});

it('tells a sheet that asks when the library is about to close it (S-013: before the keyboard is sent away)', async () => {
  const onBeforeClose = jest.fn();
  await renderWithTheme(
    <CustomBottomSheet sheetId="budget-sheet" header={{title: 'Budget'}} onBeforeClose={onBeforeClose}>
      <View />
    </CustomBottomSheet>,
  );
  // The library passes what the sheet returns; the wrapper's callers get no argument.
  await fireEvent(screen.getByTestId('mock-sheet'), 'beforeClose', {some: 'data'});
  expect(onBeforeClose).toHaveBeenCalledTimes(1);
  expect(onBeforeClose).toHaveBeenCalledWith();
});
