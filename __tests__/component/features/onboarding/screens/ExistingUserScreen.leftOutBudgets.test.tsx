/**
 * A-08 on screen: a restore that leaves budgets out (a second one for the
 * same month, or one whose category is not in the file) says how many, as
 * it already does for refunds, transfers and repeating entries. Real store
 * and database; the picker and the file read are stand-ins.
 */
import {fireEvent, screen} from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import {pick} from '@react-native-documents/picker';
import {ExistingUserScreen} from '../../../../../src/features/onboarding/screens/ExistingUserScreen';
import {resetDialogs} from '../../../../harness/mocks/dialogs';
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

let fileText = '';
beforeEach(() => {
  resetDialogs();
  setMockTranslations({'existingUser.leftOutBudgets': 'left out budgets: {{count}}'});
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

const restore = async (budgets: unknown[]) => {
  // Safe: the seeded backup file is a JSON object with a `data` object (harness/seed.ts writes it).
  const backup = seedBackup(3) as {data: Record<string, unknown>};
  fileText = JSON.stringify({...backup, data: {...backup.data, budgets}});
  await renderInApp(<ExistingUserScreen />);
  await fireEvent.press(screen.getByText('existingUser.tapToSelect'));
  // Waits: under a loaded run the restore's last write can land after the press resolves (W7).
  expect(await screen.findByText('existingUser.allDone', {}, {timeout: 4000})).toBeTruthy();
};

it('A-08 says how many budgets the restore left out', async () => {
  await restore([
    {amount: 50000, month: '2026-06', budgetType: 'monthly'},
    {amount: 70000, month: '2026-06', budgetType: 'monthly'},
    {amount: 900, month: '2026-06', budgetType: 'category', category: {name: 'Not in this file'}},
  ]);
  expect(screen.getByText('left out budgets: 2')).toBeTruthy();
});

it('A-08 says nothing when every budget came in', async () => {
  await restore([{amount: 50000, month: '2026-06', budgetType: 'monthly'}]);
  expect(screen.queryByText(/left out budgets/)).toBeNull();
});
