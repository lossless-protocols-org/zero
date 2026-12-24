/**
 * Launch item C-24: Settings > Licences shows the bundled notices file
 * (src/constants/notices.json, scripts/notices.mjs): zero's own GPL-3.0 notice
 * with its source link first, then each library and the font with its licence
 * text. A pushed page from the About section, like "What leaves this device".
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {LicencesScreen} from '../../../../../src/features/settings/screens/LicencesScreen';
import {SettingsScreen} from '../../../../../src/features/settings/screens/SettingsScreen';
import {goBack, navigate} from '../../../../../src/platform/navigationUtils';
import {flowLicenceText} from '../../../../../src/features/settings/licenceText';
import notices from '../../../../../src/constants/notices.json';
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

it("opens with zero's own notice and its source link, then the libraries, and goes back from its bar", async () => {
  await renderInApp(<LicencesScreen />);
  expect(screen.getByText('settings.licences')).toBeTruthy();
  expect(screen.getByText('settings.licencesIntro')).toBeTruthy();
  const [zero, firstLibrary] = notices.entries;
  expect(screen.getByText(`zero ${zero?.version ?? ''}`)).toBeTruthy();
  // M-002: shown flowed to the card's width, not in the file's own 80-column lines.
  // (getByText reads white space loosely, so the text node itself is compared.)
  const flowed = flowLicenceText(zero?.text ?? '');
  expect(flowed).not.toBe(zero?.text);
  expect(screen.getByText(flowed).props['children']).toBe(flowed);
  expect(zero?.text).toContain(notices.source);
  expect(screen.getByText(`${firstLibrary?.name ?? ''} ${firstLibrary?.version ?? ''}`)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('common.goBack'));
  expect(goBack).toHaveBeenCalled();
});

it('Settings opens it as a page from the About section', async () => {
  await renderInApp(<SettingsScreen />);
  await fireEvent.press(await screen.findByRole('button', {name: 'settings.licences'}));
  expect(navigate).toHaveBeenCalledWith('LicencesScreen');
});
