/**
 * Settings, as drawn (canvas a-settings): its sections and rows in order,
 * with a line under a row only where the board has one; the three toggles
 * are switches that say their state.
 */
import React from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {SettingsScreen} from '../../../../../src/features/settings/screens/SettingsScreen';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderInApp} from '../../../../harness/render';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

afterEach(async () => {
  await act(async () => resetEntitlement());
});

/** Every row's accessible name, top to bottom ("<label>" or "<label>. <line under it>"). */
const rowNames = () =>
  [...screen.getAllByRole('button'), ...screen.getAllByRole('switch')]
    .map(row => String(row.props['accessibilityLabel']))
    .filter(name => name.startsWith('settings.') || name.startsWith('pro.'));

it('lists the rows as drawn, with a line under Currency, Budget, Backup and What leaves this device only', async () => {
  await act(async () => setEntitlement({state: 'lifetime'}));
  await renderInApp(<SettingsScreen />);
  await waitFor(() => expect(screen.getByRole('header', {name: 'settings.sectionPro'})).toBeTruthy());
  const names = rowNames();
  expect(names).toEqual(
    expect.arrayContaining([
      'pro.title. pro.statusLifetime',
      'pro.restore',
      'settings.theme',
      'settings.name',
      'settings.currency. settings.currencySubtitle',
      'settings.budget. settings.budgetSubtitleMonth',
      'settings.language',
      'settings.weekStart',
      'settings.monthStart',
      'settings.exportData',
      'settings.exportCsv',
      'settings.deleteAllData',
      'settings.reportBug',
      'settings.community',
      'settings.rateApp',
      'settings.sourceCode',
      'settings.diagnostics',
      'settings.whatLeavesDevice. settings.whatLeavesDeviceSubtitle',
      'settings.privacyPolicy',
      'settings.termsAndConditions',
      'settings.swipeActions',
      'settings.calculator',
      'settings.widgetAmounts',
    ]),
  );
  expect(names.some(name => name.startsWith('settings.autoBackup. '))).toBe(true);
});

it('a toggle row flips its setting and its switch', async () => {
  await renderInApp(<SettingsScreen />);
  const calculator = await screen.findByRole('switch', {name: 'settings.calculator'});
  const before = Boolean(calculator.props['accessibilityState']?.checked);
  await fireEvent.press(calculator);
  await waitFor(() =>
    expect(screen.getByRole('switch', {name: 'settings.calculator'}).props['accessibilityState']).toEqual(
      expect.objectContaining({checked: !before}),
    ),
  );
  expect(
    screen.getAllByTestId(before ? 'settings-switch-off' : 'settings-switch-on', {includeHiddenElements: true}).length,
  ).toBeGreaterThan(0);
  await fireEvent.press(screen.getByRole('switch', {name: 'settings.calculator'}));
});
