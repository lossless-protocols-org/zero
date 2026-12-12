/**
 * Delete all data (SET-1): the session ends (onboarded flag cleared) as soon
 * as the wipe lands, before anything else is awaited, so no queued read of
 * the emptied tables can report a missing user over the Welcome screen. A
 * failure after the wipe is logged; it is not a failed delete.
 */
import {act} from '@testing-library/react-native';
import {deleteAllData} from '../../../../../src/data/services/deleteService';
import {isOnboardedPreference} from '../../../../../src/platform/onboarding';
import {rerunProducers} from '../../../../../src/pro/producers';
import {useDataActions} from '../../../../../src/features/settings/hooks/useDataActions';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/data/services/deleteService', () => ({deleteAllData: jest.fn()}));
jest.mock('../../../../../src/pro/producers', () => ({rerunProducers: jest.fn()}));

const flagWhenProducersRan: boolean[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  resetDialogs();
  flagWhenProducersRan.length = 0;
  isOnboardedPreference.set(true);
  jest.mocked(deleteAllData).mockResolvedValue(undefined);
  jest.mocked(rerunProducers).mockImplementation(async () => {
    flagWhenProducersRan.push(isOnboardedPreference.get());
  });
});

const deleteEverything = async () => {
  const {result} = await renderHookInApp(() => useDataActions());
  answerNextDialog(false); // Skip the backup
  answerNextDialog(true); // Yes, delete
  await act(() => result.current.deleteAllData());
};

it('a dismiss of the backup question is not Skip: nothing is deleted and no confirm follows (X1)', async () => {
  const {result} = await renderHookInApp(() => useDataActions());
  answerNextDialog('dismissed');
  await act(() => result.current.deleteAllData());
  expect(dialogsSaid()).toEqual(['info: settings.deleteBackupPrompt']);
  expect(deleteAllData).not.toHaveBeenCalled();
});

it('SET-1 the session has ended before the producers run', async () => {
  await deleteEverything();
  expect(flagWhenProducersRan).toEqual([false]);
  expect(isOnboardedPreference.get()).toBe(false);
  expect(dialogsSaid()).toEqual(['info: settings.deleteBackupPrompt', 'warning: settings.deleteConfirm']);
});

it('SET-1 a producers failure after the wipe is not reported as a failed delete', async () => {
  jest.mocked(rerunProducers).mockRejectedValue(new Error('scheduler down'));
  await deleteEverything();
  expect(isOnboardedPreference.get()).toBe(false);
  expect(dialogsSaid()).not.toContain('error: settings.deleteFailed');
});

it('a failed wipe keeps the session and says so', async () => {
  jest.mocked(deleteAllData).mockRejectedValue(new Error('disk'));
  await deleteEverything();
  expect(isOnboardedPreference.get()).toBe(true);
  expect(rerunProducers).not.toHaveBeenCalled();
  expect(dialogsSaid()).toContain('error: settings.deleteFailed');
});
