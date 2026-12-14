/**
 * E-16 (device pass 2026-12-13): the first start after the update, killed
 * 0.5 to 2 s in, lost "What's new in 3.0" for good. Opening it must record
 * nothing: only its dismissal does (HomeStack.whatsNewSeen.test.tsx), so a
 * start that ends before then (a kill) opens it again on the next start.
 */
import React from 'react';
import {act, render} from '@testing-library/react-native';
import {Linking} from 'react-native';
import {ProAnnouncements} from '../../../src/navigation/ProAnnouncements';
import * as firstSeen from '../../../src/platform/firstSeenVersion';
import * as version from '../../../src/platform/getVersion';
import * as navigationUtils from '../../../src/platform/navigationUtils';
import {whatsNewSeenPreference} from '../../../src/platform/proNotices';

jest.mock('../../../src/pro/entitlementStore', () => require('../../harness/mocks/entitlement').entitlementStoreMock());
jest.mock('../../../src/ui/context/DialogContext', () => require('../../harness/mocks/dialogs').dialogContextMock());
jest.mock('react-i18next', () => require('../../harness/mocks/reactI18next'));
jest.mock('../../../src/platform/afterInteractions', () => ({
  afterInteractions: (work: () => void) => {
    work();
    return {cancel: () => undefined};
  },
}));

beforeEach(() => {
  jest.spyOn(navigationUtils, 'navigate').mockImplementation(() => undefined);
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  jest.spyOn(firstSeen, 'getFirstSeenVersion').mockReturnValue('2.8.0');
  jest.spyOn(version, 'getAppVersion').mockReturnValue('3.0.0');
  whatsNewSeenPreference.set(false);
});
afterEach(() => jest.restoreAllMocks());

it("opening What's new records nothing, so a start killed before it is dismissed opens it again", async () => {
  const killed = await render(<ProAnnouncements />);
  await act(async () => {});
  expect(navigationUtils.navigate).toHaveBeenCalledWith('WhatsNewScreen');
  expect(whatsNewSeenPreference.get()).toBe(false);
  await killed.unmount();

  await render(<ProAnnouncements />);
  await act(async () => {});
  expect(navigationUtils.navigate).toHaveBeenCalledTimes(2);
});

it('once dismissed (recorded by the screen leaving the stack), it is not opened again', async () => {
  whatsNewSeenPreference.set(true);
  await render(<ProAnnouncements />);
  await act(async () => {});
  expect(navigationUtils.navigate).not.toHaveBeenCalled();
});
