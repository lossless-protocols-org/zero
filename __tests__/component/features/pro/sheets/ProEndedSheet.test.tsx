/** Said once when Pro ends: what stopped, that nothing was lost, and two ways out. */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {ProEndedSheet} from '../../../../../src/features/pro/sheets/ProEndedSheet';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderInApp} from '../../../../harness/render';
import {setStoredMonthStartDay} from '../../../../../src/pro/monthStart';
import {autoBackupLastAtPreference, autoBackupOnPreference} from '../../../../../src/platform/backupPreferences';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));

jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

beforeEach(() => {
  jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
  jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.restoreAllMocks();
});

it('says Pro has ended and that the data is kept', async () => {
  autoBackupOnPreference.set(false);
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  expect(screen.getByRole('header', {name: 'pro.endedTitle'})).toBeTruthy();
  expect(screen.getByText('pro.endedBody')).toBeTruthy();
  expect(screen.queryByText(/pro.endedAutoBackup/)).toBeNull();
});

it('OK closes it and opens nothing', async () => {
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  await fireEvent.press(screen.getByRole('button', {name: 'common.ok'}));
  expect(SheetManager.hide).toHaveBeenCalledWith('pro-ended-sheet');
  expect(SheetManager.show).not.toHaveBeenCalled();
});

it('Resume closes it, then opens the upgrade sheet', async () => {
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  await fireEvent.press(screen.getByRole('button', {name: 'pro.resume'}));
  expect(SheetManager.hide).toHaveBeenCalledWith('pro-ended-sheet');
  expect(SheetManager.show).toHaveBeenCalledWith('upgrade-sheet');
});

it('with automatic backup on and none made yet (P10): says it stopped too', async () => {
  autoBackupOnPreference.set(true);
  autoBackupLastAtPreference.set(0);
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  expect(screen.getByText('pro.endedAutoBackup')).toBeTruthy();
  autoBackupOnPreference.set(false);
});

it('with automatic backup on (P10): says it stopped, with the last one’s date', async () => {
  autoBackupOnPreference.set(true);
  autoBackupLastAtPreference.set(Date.UTC(2026, 10, 11, 16, 10));
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  expect(screen.getByText('pro.endedAutoBackupLast')).toBeTruthy();
  autoBackupOnPreference.set(false);
});

it('with a month start day chosen (P11): says months are calendar months again, and that the day is kept', async () => {
  setStoredMonthStartDay(7);
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  expect(screen.getByText('pro.endedMonthStart')).toBeTruthy();
  setStoredMonthStartDay(1);
});

it('without one, says nothing about months', async () => {
  setStoredMonthStartDay(1);
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  expect(screen.queryByText('pro.endedMonthStart')).toBeNull();
});

// Same flaw as the upgrade sheet (fix run 2026-12-13): every line and both buttons sat in a plain
// View, so with every line shown at a large text size Resume and OK fell below the sheet. The lines
// scroll in the sheet's own ScrollView and give way; the buttons sit under them, outside, in reach.
it('scrolls its lines so Resume and OK stay reachable at a large text size', async () => {
  autoBackupOnPreference.set(true);
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  const body = screen.getByTestId('pro-ended-body');
  expect(body.type).toBe('RCTScrollView');
  expect(body.props['simultaneousHandlers']).toBeDefined();
  expect(StyleSheet.flatten(body.props['style'])).toMatchObject({flexShrink: 1});
  expect(body).toContainElement(screen.getByText('pro.endedBody'));
  expect(body).toContainElement(screen.getByText(/pro\.endedAutoBackup/));
  for (const name of ['pro.resume', 'common.ok']) {
    expect(body).not.toContainElement(screen.getByRole('button', {name}));
  }
  expect(StyleSheet.flatten(screen.getByTestId('pro-ended-sheet').props['style'])).toMatchObject({flexShrink: 1});
  autoBackupOnPreference.set(false);
});

// Moto walk 2026-12-22: the notice said "has ended" while Google Play still called the plan active
// with a declined payment. Pro is off, and it can still come back by itself.
it('on hold: says it is on hold and why, not that it has ended', async () => {
  await act(async () => setEntitlement({state: 'onHold', productId: 'zero_pro_monthly'}));
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  expect(screen.getByRole('header', {name: 'pro.onHoldTitle'})).toBeTruthy();
  expect(screen.queryByText('pro.endedTitle')).toBeNull();
  expect(screen.getByText('pro.statusOnHold')).toBeTruthy();
  expect(screen.getByText('pro.endedBody')).toBeTruthy();
});

it('ended: gives no hold reason', async () => {
  await act(async () => setEntitlement({state: 'expired', productId: 'zero_pro_monthly'}));
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
  expect(screen.queryByText(/^pro\.status/)).toBeNull();
});
