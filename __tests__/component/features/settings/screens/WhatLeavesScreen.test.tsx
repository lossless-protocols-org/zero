/**
 * P5-B1 (design audit 2026-12): "What leaves this device" is a pushed page,
 * not a dialog of three paragraphs. The answer first ("Nothing", one line
 * under it), then what exists outside zero's reach as four rows. Settings'
 * row opens it.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {WhatLeavesScreen} from '../../../../../src/features/settings/screens/WhatLeavesScreen';
import {SettingsScreen} from '../../../../../src/features/settings/screens/SettingsScreen';
import {goBack, navigate} from '../../../../../src/platform/navigationUtils';
import {resetEntitlement} from '../../../../harness/mocks/entitlement';
import {renderInApp} from '../../../../harness/render';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

afterEach(async () => {
  jest.mocked(navigate).mockClear();
  await act(async () => resetEntitlement());
});

it('says the answer first, then the four things outside zero, and goes back from its bar', async () => {
  await renderInApp(<WhatLeavesScreen />);
  expect(screen.getByText('settings.whatLeavesDevice')).toBeTruthy();
  expect(screen.getByText('settings.whatLeavesAnswer')).toBeTruthy();
  expect(screen.getByText('settings.whatLeavesAnswerLine')).toBeTruthy();
  expect(screen.getByText('settings.whatLeavesOutside')).toBeTruthy();
  for (const key of [
    'settings.whatLeavesRowStore',
    'settings.whatLeavesRowExports',
    'settings.whatLeavesRowBackup',
    'settings.whatLeavesRowAccess',
  ]) {
    expect(screen.getByText(key)).toBeTruthy();
  }
  await fireEvent.press(screen.getByLabelText('common.goBack'));
  expect(goBack).toHaveBeenCalled();
});

it('Settings opens it as a page', async () => {
  await renderInApp(<SettingsScreen />);
  await fireEvent.press(
    await screen.findByRole('button', {name: 'settings.whatLeavesDevice, settings.whatLeavesDeviceSubtitle'}),
  );
  expect(navigate).toHaveBeenCalledWith('WhatLeavesScreen');
});
