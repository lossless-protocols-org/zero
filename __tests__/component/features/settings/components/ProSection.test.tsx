/**
 * Settings → zero Pro (3.0): the one upgrade entry, with a line saying where
 * the purchase stands; Restore; the store's page for a subscription; and the
 * rows only Pro shows, counted and removable (law L9).
 */
import React from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {Platform} from 'react-native';
import {SheetManager} from 'react-native-actions-sheet';
import * as proData from '../../../../../src/data/services/proDataService';
import {ProSection} from '../../../../../src/features/settings/components/ProSection';
import {nativeBilling} from '../../../../../src/pro/billing';
import type {Entitlement} from '../../../../../src/pro/schema';
import type {ExportOutcome} from '../../../../../src/data/backup/export/exportFiles';
import {answerDialogs, dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {nextStoreAnswer, resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import type {FakeBilling} from '../../../../harness/fakeBilling';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderWithTheme} from '../../../../harness/render';

// Settings counts kept Pro data on focus (useFreshWhileFocused); rendered alone, mounted is focused.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/pro/billing', () => ({
  nativeBilling: require('../../../../harness/fakeBilling').createFakeBilling(),
}));

const billing = nativeBilling as FakeBilling;
let kept = 0;
const exportData = jest.fn<Promise<ExportOutcome>, []>();

beforeEach(() => {
  kept = 0;
  billing.calls.length = 0;
  jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
  jest.spyOn(proData, 'countKeptProData').mockImplementation(async () => kept);
  jest
    .spyOn(proData, 'countKeptProDataByKind')
    .mockImplementation(async () => (kept > 0 ? [{kind: 'accounts', count: kept}] : []));
  exportData.mockReset().mockResolvedValue('saved');
  jest.spyOn(proData, 'removeProData').mockImplementation(async () => {
    kept = 0;
  });
  setMockTranslations({'pro.endsOn': 'Pro ends on {{date}}', 'pro.keptSubtitle': '{{count}} hidden'});
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  resetDialogs();
  jest.restoreAllMocks();
});

const open = async (entitlement: Partial<Entitlement> = {}) => {
  await act(async () => setEntitlement(entitlement));
  await renderWithTheme(<ProSection exportData={exportData} />);
  await waitFor(() => expect(screen.getByRole('header', {name: 'settings.sectionPro'})).toBeTruthy());
};
/** The first row's accessible name: "<label>. <subtitle>". */
const proRow = (subtitle: string) => screen.getByRole('button', {name: `pro.title, ${subtitle}`});
const has = (label: string) =>
  screen.queryByRole('button', {name: new RegExp(`^${label.replace('.', '\\.')}`)}) !== null;

it('the first row opens the upgrade sheet', async () => {
  await open();
  await fireEvent.press(proRow('pro.rowSubtitle'));
  expect(SheetManager.show).toHaveBeenCalledWith('upgrade-sheet');
});

it.each([
  ['none', 'pro.rowSubtitle'],
  ['trial', 'pro.statusTrial'],
  ['subscribed', 'pro.statusSubscribed'],
  ['grace', 'pro.statusGrace'],
  ['pending', 'pro.statusPending'],
  ['onHold', 'pro.statusOnHold'],
  ['expired', 'pro.statusExpired'],
  ['revoked', 'pro.statusRevoked'],
] as const)('in state %s the row says %s', async (state, subtitle) => {
  await open({state});
  expect(proRow(subtitle)).toBeTruthy();
});

it.each([
  ['zero_pro', 'pro.statusSubscribed'],
  ['zero_pro_monthly', 'pro.statusSubscribed'],
  ['zero_pro_yearly', 'pro.statusSubscribedYearly'],
] as const)('a paid subscription to %s names its plan: %s', async (productId, subtitle) => {
  await open({state: 'subscribed', productId});
  expect(proRow(subtitle)).toBeTruthy();
});

// B-02: Google Play shows a refund only as the purchase no longer being returned, and the same
// absence comes from a restored phone, cleared Play Store data or another Google account. Only the
// App Store reports a refund itself. The entitlement is the same (`revoked`); the words are not.
describe('a purchase the store took back or no longer returns (B-02)', () => {
  it('on Google Play it reads "not found on this Google account", never "Refunded", with Restore beside it', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await open({state: 'revoked', productId: 'zero_pro_yearly', endedAtMs: 1});
    expect(proRow('pro.statusNotFound')).toBeTruthy();
    expect(screen.queryByRole('button', {name: /pro\.statusRevoked/})).toBeNull();
    expect(screen.queryByText(/Refunded/i)).toBeNull();
    expect(has('pro.restore')).toBe(true);
  });

  it('on the App Store, which reports a refund itself, it still reads "Refunded"', async () => {
    expect(Platform.OS).toBe('ios');
    await open({state: 'revoked', productId: 'zero_pro_yearly', endedAtMs: 1});
    expect(proRow('pro.statusRevoked')).toBeTruthy();
    expect(screen.queryByRole('button', {name: /pro\.statusNotFound/})).toBeNull();
    expect(has('pro.restore')).toBe(true);
  });

  it('every other state reads the same on Google Play as on the App Store', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    for (const [state, subtitle] of [
      ['none', 'pro.rowSubtitle'],
      ['trial', 'pro.statusTrial'],
      ['subscribed', 'pro.statusSubscribed'],
      ['pending', 'pro.statusPending'],
      // onHold differs on purpose (B-06): Play's suspension is also a pause; tested above.
      ['expired', 'pro.statusExpired'],
    ] as const) {
      await open({state});
      expect(proRow(subtitle)).toBeTruthy();
      await screen.unmount();
    }
  });
});

it('a cancelled subscription says when Pro ends, where the store reports the date', async () => {
  await open({state: 'subscribed', willRenew: false, expiresAtMs: new Date(2026, 11, 12, 10).getTime()});
  const row = screen.getByRole('button', {name: /^pro\.title, Pro ends on /});
  expect(row.props['accessibilityLabel']).toMatch(/12/);
  expect(row.props['accessibilityLabel']).toMatch(/Dec/);
});

/**
 * B-06: Google Play gives no end date, so a cancelled subscription used to read "Active · Monthly"
 * until Pro went off. It now says it will not renew, without a date it cannot know.
 */
it('with no date from the store (Google Play), a cancelled subscription says it will not renew', async () => {
  await open({state: 'subscribed', willRenew: false, expiresAtMs: null});
  expect(proRow('pro.statusWillNotRenew')).toBeTruthy();
});

it('a cancelled free trial with no date says it will not renew either', async () => {
  await open({state: 'trial', willRenew: false, expiresAtMs: null});
  expect(proRow('pro.statusWillNotRenew')).toBeTruthy();
});

/**
 * B-06: on Google Play a suspended subscription is either paused or past a failed payment, and
 * zero cannot tell which: the words are true for both and say where to fix it. The App Store has
 * no pause, so there it is the failed payment.
 */
it('on Android an on-hold subscription names both causes and Google Play', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  await open({state: 'onHold'});
  expect(proRow('pro.statusOnHoldPlay')).toBeTruthy();
});

it('on iOS an on-hold subscription keeps the payment words', async () => {
  expect(Platform.OS).toBe('ios');
  await open({state: 'onHold'});
  expect(proRow('pro.statusOnHold')).toBeTruthy();
});

it('"Manage subscription" opens the store’s page', async () => {
  await open({state: 'subscribed', productId: 'zero_pro_yearly'});
  await fireEvent.press(screen.getByRole('button', {name: /^pro\.manage, /}));
  expect(billing.calls).toEqual(['openManageSubscriptions']);
});

it('"Manage subscription" shows exactly when a store subscription exists', async () => {
  for (const state of ['trial', 'subscribed', 'grace', 'onHold'] as const) {
    await open({state});
    expect({state, manage: has('pro.manage')}).toEqual({state, manage: true});
    await screen.unmount();
  }
  for (const state of ['none', 'pending', 'expired', 'revoked'] as const) {
    await open({state});
    expect({state, manage: has('pro.manage')}).toEqual({state, manage: false});
    await screen.unmount();
  }
});

it('"Restore purchases" is always there, Pro on or not (canvas a-settings), and says how it went', async () => {
  for (const state of ['none', 'trial', 'subscribed', 'grace', 'expired'] as const) {
    await open({state});
    expect({state, restore: has('pro.restore')}).toEqual({state, restore: true});
    await screen.unmount();
  }
  await open({state: 'expired'});
  nextStoreAnswer({state: 'subscribed'}, {kind: 'known', records: 1});
  await fireEvent.press(screen.getByRole('button', {name: 'pro.restore'}));
  await waitFor(() => expect(dialogsSaid()).toEqual(['success: pro.restored']));
});

describe('data only Pro shows (L9)', () => {
  it('is not mentioned when there is none', async () => {
    await open({state: 'expired'});
    expect(has('pro.keptTitle')).toBe(false);
    expect(has('pro.keptRemove')).toBe(false);
  });

  it('is not mentioned while Pro is on: nothing is hidden then', async () => {
    kept = 4;
    await open({state: 'subscribed'});
    expect(has('pro.keptTitle')).toBe(false);
  });

  it('is counted and explained when Pro is off', async () => {
    kept = 4;
    await open({state: 'expired'});
    const row = await screen.findByRole('button', {name: 'pro.keptTitle, 4 hidden'});
    await fireEvent.press(row);
    expect(dialogsSaid()).toEqual(['info: pro.keptBody']);
  });

  it('is removed only after a backup is offered and a confirmation, and the rows then go', async () => {
    kept = 4;
    await open({state: 'expired'});
    await fireEvent.press(await screen.findByRole('button', {name: 'pro.keptRemove'}));
    await waitFor(() =>
      expect(dialogsSaid()).toEqual([
        'info: pro.keptRemoveAsk',
        'warning: pro.keptRemoveConfirm',
        'success: pro.keptRemoved',
      ]),
    );
    expect(exportData).toHaveBeenCalledTimes(1);
    expect(proData.removeProData).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(has('pro.keptRemove')).toBe(false));
  });

  it('is left alone when the confirmation is declined', async () => {
    kept = 4;
    await open({state: 'expired'});
    answerDialogs([false, false]); // Skip the backup, then decline
    await fireEvent.press(await screen.findByRole('button', {name: 'pro.keptRemove'}));
    await waitFor(() => expect(dialogsSaid()).toEqual(['info: pro.keptRemoveAsk', 'warning: pro.keptRemoveConfirm']));
    expect(proData.removeProData).not.toHaveBeenCalled();
    expect(has('pro.keptRemove')).toBe(true);
  });

  it('a removal that fails says nothing was changed', async () => {
    kept = 4;
    jest.mocked(proData.removeProData).mockRejectedValue(new Error('disk full'));
    await open({state: 'expired'});
    await fireEvent.press(await screen.findByRole('button', {name: 'pro.keptRemove'}));
    await waitFor(() =>
      expect(dialogsSaid()).toEqual([
        'info: pro.keptRemoveAsk',
        'warning: pro.keptRemoveConfirm',
        'error: pro.keptRemoveFailed',
      ]),
    );
    expect(has('pro.keptRemove')).toBe(true);
  });
});
