/**
 * BK4 (design audit 2026-12): after an export, say where the file is. On
 * Android zero wrote it to Downloads, so the alert names it there; on iOS the
 * person chose the place in the share sheet, so it only says it is done. A
 * failure keeps its own message.
 */
import {act} from '@testing-library/react-native';
import {useDataActions} from '../../../../../src/features/settings/hooks/useDataActions';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

beforeEach(() => setMockTranslations({'settings.exportSavedAndroid': 'Saved to Downloads as {{fileName}}.'}));
afterEach(() => {
  resetDialogs();
  setMockTranslations({});
});

it('a file saved in Downloads is named', async () => {
  const {result} = await renderHookInApp(() => useDataActions());
  await act(async () => result.current.onExportResult(true, undefined, 'zero_v6_20261205101500.json'));
  expect(dialogsSaid()).toEqual(['success: Saved to Downloads as zero_v6_20261205101500.json.']);
});

it('a file shared from the share sheet is only said to be done', async () => {
  const {result} = await renderHookInApp(() => useDataActions());
  await act(async () => result.current.onExportResult(true));
  expect(dialogsSaid()).toEqual(['success: settings.exportSharedIos']);
});

it('a saved file over the restore limit is said to be saved, then warned about (B131)', async () => {
  const {result} = await renderHookInApp(() => useDataActions());
  await act(async () => result.current.onExportResult(true, 'This backup is 26.1 MB.', 'zero_v6_20261205101500.json'));
  expect(dialogsSaid()).toEqual([
    'success: Saved to Downloads as zero_v6_20261205101500.json.',
    'warning: This backup is 26.1 MB.',
  ]);
});

it('a failure says its own message, or the general one', async () => {
  const {result} = await renderHookInApp(() => useDataActions());
  await act(async () => result.current.onExportResult(false, 'No user profile was found.'));
  await act(async () => result.current.onExportResult(false));
  expect(dialogsSaid()).toEqual(['error: No user profile was found.', 'error: settings.exportError']);
});
