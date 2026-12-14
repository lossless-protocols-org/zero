/**
 * W7 fault 2 (iOS pass): restoring a backup with Pro added the entries its repeating rules had
 * come due for since the backup was made (19 for the owner's year file), and nothing said so.
 * The restore runs the rules at once (useExistingUser, plan P9), so the summary now says how
 * many entries they added, after the A-08 pattern. Real store, database and producers; the
 * picker, the file read and the reminders module are stand-ins.
 */
import {fireEvent, screen} from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import {pick} from '@react-native-documents/picker';
import {ExistingUserScreen} from '../../../../../src/features/onboarding/screens/ExistingUserScreen';
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../../src/data/database/database';
import {startRecurringProducers} from '../../../../../src/pro/producers';
import {resetDialogs} from '../../../../harness/mocks/dialogs';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';
import {seedBackup} from '../../../../harness/seed';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/platform/storagePermission', () => ({requestStoragePermission: async () => true}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  usePreventRemove: jest.fn(),
}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/native/specs/NativeReminders', () => ({
  __esModule: true,
  default: {replaceAll: jest.fn(async () => undefined), permission: jest.fn(), requestPermission: jest.fn()},
}));

let fileText = '';
beforeAll(() => startRecurringProducers(({title}) => ({title, body: 'Due'})));
beforeEach(() => {
  resetDialogs();
  resetEntitlement();
  setMockTranslations({'existingUser.madeByRules': 'made by rules: {{count}}'});
  jest
    .mocked(pick)
    .mockResolvedValue([{uri: 'file:///b/picked', name: 'picked', size: 2048, error: null}] as unknown as Awaited<
      ReturnType<typeof pick>
    >); // only the fields the hook reads
  jest
    .mocked(RNFS.readFile)
    .mockImplementation(async (_path: string, encoding?: string) =>
      encoding === 'base64' ? Buffer.from(fileText, 'utf8').toString('base64') : fileText,
    );
});
afterEach(() => setMockTranslations({}));

/** A monthly rule of a fixed amount whose first day is `startDate`, as a v6 file writes it. */
const rule = (ref: string, startDate: string, amount: number | null = 499) => ({
  ref,
  target: 'expense',
  title: `Rule ${ref}`,
  category: {name: 'Subscriptions'},
  account: 'Cash',
  amount,
  cadence: 'monthly',
  interval: 1,
  startDate,
  endDate: null,
  nextIndex: 0,
  remindDaysBefore: null,
  active: true,
});

const restore = async (recurring: unknown[]) => {
  // Safe: the seeded backup file is a JSON object with a `data` object (harness/seed.ts writes it).
  const backup = seedBackup(3, {accounts: true}) as {data: Record<string, unknown>};
  fileText = JSON.stringify({...backup, data: {...backup.data, recurring}});
  await renderInApp(<ExistingUserScreen />);
  await fireEvent.press(screen.getByText('existingUser.tapToSelect'));
  // Waited for, not read at once: with Pro the restore also runs the producers, and under load
  // that can outlast the press's own act (one miss in eight runs when read at once).
  expect(await screen.findByText('existingUser.allDone', {}, {timeout: 10000})).toBeTruthy();
};

/** The local day `days` from today, YYYY-MM-DD, as the rules read days. */
const dayFromToday = (days: number): string => {
  const day = new Date();
  day.setDate(day.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
};

it('with Pro, says how many entries the rules added straight after the restore', async () => {
  setEntitlement({state: 'subscribed'});
  await restore([rule('r1', dayFromToday(-3)), rule('r2', dayFromToday(-1)), rule('r3', dayFromToday(5))]);
  // The fault as seen: the rows are made during the restore itself, before Continue.
  expect(
    await database
      .get('expenses')
      .query(Q.where('recurring_id', Q.notEq(null)))
      .fetchCount(),
  ).toBe(2);
  expect(screen.getByText('made by rules: 2')).toBeTruthy();
});

it('says nothing when no rule had anything due', async () => {
  setEntitlement({state: 'subscribed'});
  await restore([rule('r1', dayFromToday(5))]);
  expect(screen.queryByText(/made by rules/)).toBeNull();
});

it('without Pro the rules make nothing, and nothing is said', async () => {
  await restore([rule('r1', dayFromToday(-3))]);
  expect(screen.queryByText(/made by rules/)).toBeNull();
});
