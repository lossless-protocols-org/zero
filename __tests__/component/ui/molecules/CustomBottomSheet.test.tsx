/**
 * CustomBottomSheet's header is AppBar's sheet variant (design audit
 * 2026-12, P4-H12; B5 build spec §1): one change for all 18 sheets. The
 * title at 17, a header; the close a 48 IconButton named Close with no filled
 * circle (X5). The native sheet cannot open under jest, so the library is
 * stood in by a view that draws the header it is given and the children.
 */
import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {CustomBottomSheet} from '../../../../src/ui/molecules/CustomBottomSheet';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('react-native-actions-sheet', () => {
  const {View: MockView} = require('react-native');
  const MockSheet = ({CustomHeaderComponent, children}: {CustomHeaderComponent?: unknown; children?: unknown}) => (
    <MockView>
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
