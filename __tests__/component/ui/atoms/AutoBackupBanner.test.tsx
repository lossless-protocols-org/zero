/**
 * M8 (audit 2026-11-29): a failing automatic backup was said only inside
 * Settings, so nobody who stays on Home learned that their copies had
 * stopped. Home now carries one quiet line, in the data-error banner's
 * pattern, for as long as the last attempt failed and Pro is on.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {AutoBackupBanner} from '../../../../src/ui/atoms/AutoBackupBanner';
import {autoBackupOnPreference, autoBackupStatusPreference} from '../../../../src/platform/backupPreferences';
import {resetEntitlement, setEntitlement} from '../../../harness/mocks/entitlement';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/pro/entitlementStore', () =>
  require('../../../harness/mocks/entitlement').entitlementStoreMock(),
);

afterEach(async () => {
  await act(async () => resetEntitlement());
  autoBackupOnPreference.set(false);
  autoBackupStatusPreference.set('none');
});

it.each(['failed', 'folderLost', 'noKey'] as const)(
  'with Pro, a last backup that %s is said, and opens its screen',
  async status => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    autoBackupOnPreference.set(true);
    autoBackupStatusPreference.set(status);
    const open = jest.fn();
    await renderWithTheme(<AutoBackupBanner onPress={open} />);
    expect(screen.getByText('autoBackup.homeBanner')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button'));
    expect(open).toHaveBeenCalledTimes(1);
  },
);

it('says nothing when the last backup worked, when backup is off, or without Pro (the status stays on disk)', async () => {
  autoBackupOnPreference.set(true);
  autoBackupStatusPreference.set('failed');
  await renderWithTheme(<AutoBackupBanner onPress={jest.fn()} />);
  expect(screen.queryByText('autoBackup.homeBanner')).toBeNull();
  await act(async () => setEntitlement({state: 'subscribed'}));
  expect(screen.getByText('autoBackup.homeBanner')).toBeTruthy();
  await act(async () => autoBackupStatusPreference.set('ok'));
  expect(screen.queryByText('autoBackup.homeBanner')).toBeNull();
  await act(async () => {
    autoBackupStatusPreference.set('failed');
    autoBackupOnPreference.set(false);
  });
  expect(screen.queryByText('autoBackup.homeBanner')).toBeNull();
});
