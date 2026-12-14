/**
 * "I have a backup" (onboarding), a JSON backup restored on the real LokiJS
 * database and store; the picker and the file read are stand-ins.
 * - Fix run F1, F17 (A-308): choosing a second file and cancelling it at the
 *   replace warning kept the data but dropped the finished restore.
 * - F03 (A-001, I-001): a refused file is said as an error, apart from the card's title.
 * - F16 (A-307, I-203): a restore of months that start on the 25th opened the next, future period.
 */
import {act} from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import {pick} from '@react-native-documents/picker';
import {database} from '../../../../../../src/data/database/database';
import {useExistingUser} from '../../../../../../src/features/onboarding/screens/ExistingUserScreen/useExistingUser';
import {store} from '../../../../../../src/store/store';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../../../../../harness/mocks/dialogs';
import {renderHookInApp} from '../../../../../harness/render';
import {seedBackup} from '../../../../../harness/seed';
import {resetEntitlement, setEntitlement} from '../../../../../harness/mocks/entitlement';

jest.mock('react-i18next', () => require('../../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../../src/ui/context/DialogContext', () =>
  require('../../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../../src/pro/entitlementStore', () =>
  require('../../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../../src/platform/storagePermission', () => ({requestStoragePermission: async () => true}));

/** What the next picked file holds, as text. */
let fileText = '';

const pickFile = (name: string) =>
  jest
    .mocked(pick)
    .mockResolvedValue([{uri: `file:///b/${name}`, name, size: 2048, error: null}] as unknown as Awaited<
      ReturnType<typeof pick>
    >); // only the fields the hook reads

beforeEach(() => {
  resetDialogs();
  pickFile('zero-backup.json');
  fileText = JSON.stringify(seedBackup(25));
  jest
    .mocked(RNFS.readFile)
    .mockImplementation(async (_path: string, encoding?: string) =>
      encoding === 'base64' ? Buffer.from(fileText, 'utf8').toString('base64') : fileText,
    );
});

const expenses = () => database.get('expenses').query().fetchCount();

it('keeps the finished restore and Continue when a second file is cancelled at the replace warning', async () => {
  const {result} = await renderHookInApp(() => useExistingUser());
  await act(() => result.current.importData());
  expect(result.current.isSyncComplete).toBe(true);
  expect(result.current.fileName).toBe('zero-backup.json');
  const restored = result.current.syncStats.expenses;
  expect(restored).toBe(25);

  pickFile('other.json');
  answerNextDialog(false);
  await act(() => result.current.reUpload());

  expect(dialogsSaid()).toEqual(['warning: existingUser.replaceDataWarning']);
  expect(result.current.isSyncComplete).toBe(true);
  expect(result.current.fileName).toBe('zero-backup.json');
  expect(result.current.syncStats.expenses).toBe(restored);
  expect(await expenses()).toBe(25);
});

it('keeps the finished restore when the second file is refused, and says why as an error', async () => {
  const {result} = await renderHookInApp(() => useExistingUser());
  await act(() => result.current.importData());

  fileText = 'hello, not a backup';
  pickFile('hello.txt');
  await act(() => result.current.reUpload());

  expect(result.current.isSyncComplete).toBe(true);
  expect(result.current.fileName).toBe('zero-backup.json');
  expect(result.current.uploadError).toBe('existingUser.invalidJson');
});

it('says a refused file as an error and keeps the plain prompts and progress apart', async () => {
  fileText = 'hello, not a backup';
  pickFile('hello.txt');
  const {result} = await renderHookInApp(() => useExistingUser());
  expect(result.current.uploadError).toBeNull();

  await act(() => result.current.importData());
  expect(result.current.uploadError).toBe('existingUser.invalidJson');
  expect(result.current.isSyncComplete).toBe(false);

  fileText = JSON.stringify(seedBackup(25));
  pickFile('zero-backup.json');
  await act(() => result.current.importData());
  expect(result.current.uploadError).toBeNull();
  expect(result.current.isSyncComplete).toBe(true);
});

it('a new attempt after a failed restore clears the failed one, even when the new file is refused', async () => {
  const importService =
    require('../../../../../../src/data/services/importService') as typeof import('../../../../../../src/data/services/importService');
  jest.spyOn(importService, 'importAllData').mockRejectedValueOnce(new Error('disk full'));
  const {result} = await renderHookInApp(() => useExistingUser());
  await act(() => result.current.importData());
  expect(result.current.syncError).toBe('existingUser.syncFailed');
  expect(result.current.fileName).toBe('zero-backup.json');

  fileText = 'hello, not a backup';
  pickFile('hello.txt');
  await act(() => result.current.reUpload());

  expect(result.current.syncError).toBeNull();
  expect(result.current.fileName).toBeNull();
  expect(result.current.syncStatus.expenses).toBe('pending');
  expect(result.current.uploadError).toBe('existingUser.invalidJson');
  jest.restoreAllMocks();
});

describe('a backup whose months start on the 25th', () => {
  beforeEach(() => {
    setEntitlement({state: 'subscribed'}); // a month start day applies with Pro
    jest.useFakeTimers({now: new Date(2026, 11, 8, 10), advanceTimers: true});
    const backup = seedBackup(25) as {data: {users: Array<Record<string, unknown>>}}; // the seed's envelope
    for (const user of backup.data.users) {
      user['monthStartDay'] = 25;
    }
    fileText = JSON.stringify(backup);
  });
  afterEach(() => {
    jest.useRealTimers();
    resetEntitlement();
  });

  it('after restoring it, opens the period today is in', async () => {
    const {result} = await renderHookInApp(() => useExistingUser());
    await act(() => result.current.importData());
    expect(result.current.isSyncComplete).toBe(true);
    // 8 Dec with months from the 25th is in "November" (25 Nov – 24 Dec), not December (25 Dec – 24 Jan).
    const {monthIndex, year} = store.getState().monthSelection;
    expect({monthIndex, year}).toEqual({monthIndex: 10, year: 2026});
  });
});
