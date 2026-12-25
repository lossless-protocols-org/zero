/**
 * The "Restore your data" step, mounted on the real store and database; the
 * picker, the file read and the navigator's remove guard are stand-ins.
 * - Fix run F1, F02 (B03, I-002): only the on-screen back was hidden while a
 *   restore ran or once it had finished; Android back and iOS swipe-back still left.
 * - F03 (A-001, I-001): a refused file replaced the card's title in ink instead of
 *   being said in red under the card.
 */
import {fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import RNFS from 'react-native-fs';
import {pick} from '@react-native-documents/picker';
import {ExistingUserScreen} from '../../../../../src/features/onboarding/screens/ExistingUserScreen';
import {resetDialogs} from '../../../../harness/mocks/dialogs';
import {renderInApp, themeColors} from '../../../../harness/render';
import {seedBackup} from '../../../../harness/seed';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/platform/storagePermission', () => ({requestStoragePermission: async () => true}));
const mockPreventRemove = jest.fn<void, [boolean, () => void]>();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  usePreventRemove: (prevent: boolean, callback: () => void) => mockPreventRemove(prevent, callback),
}));

let fileText = '';

beforeEach(() => {
  resetDialogs();
  mockPreventRemove.mockReset();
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

const chooseFile = async () => {
  await fireEvent.press(screen.getByText('existingUser.tapToSelect'));
};

/** Whether the screen last asked the navigator to refuse leaving it. */
const leavingBlocked = () => mockPreventRemove.mock.calls.at(-1)?.[0];

it('blocks leaving the screen while a restore is running or once it has finished', async () => {
  fileText = JSON.stringify(seedBackup(25));
  await renderInApp(<ExistingUserScreen />);
  expect(leavingBlocked()).toBe(false);

  await chooseFile();

  // Waits: under a loaded run the restore's last write can land after the press resolves (W7).
  expect(await screen.findByText('existingUser.allDone', {}, {timeout: 4000})).toBeTruthy();
  expect(leavingBlocked()).toBe(true);
  expect(screen.queryByLabelText('common.goBack')).toBeNull();
});

it('shows a refused file as red error text under the card and keeps the card title', async () => {
  fileText = 'hello, not a backup';
  await renderInApp(<ExistingUserScreen />);
  await chooseFile();

  expect(screen.getByText('existingUser.chooseFile')).toBeTruthy();
  const error = screen.getByText('existingUser.invalidJson');
  const colors = await themeColors();
  expect(StyleSheet.flatten(error.props['style']).color).toBe(colors.error);
  expect(leavingBlocked()).toBe(false);
});

// ONB-014 (R6, reopens F02): for about a second after the pick, while the file was read, the card still said
// "Choose your backup file" with Go back showing, and an Android back left to Welcome while the restore ran on
// unseen. From the moment the pick returns the screen says it is opening the file and will not be left.
it('holds the screen and says it is opening the file from the moment the pick returns', async () => {
  fileText = JSON.stringify(seedBackup(3));
  let release: () => void = () => undefined;
  const held = new Promise<void>(resolve => {
    release = resolve;
  });
  const read = jest.mocked(RNFS.readFile).getMockImplementation();
  jest.mocked(RNFS.readFile).mockImplementation(async (path: string, encoding?: string) => {
    await held;
    return read ? read(path, encoding) : '';
  });
  await renderInApp(<ExistingUserScreen />);

  // Not awaited: the press settles only once the file is read, and this looks at the screen before that.
  const choosing = fireEvent.press(screen.getByText('existingUser.tapToSelect'));

  expect(await screen.findByText('existingUser.unlocking')).toBeTruthy();
  expect(leavingBlocked()).toBe(true);
  expect(screen.queryByLabelText('common.goBack')).toBeNull();

  release();
  expect(await screen.findByText('existingUser.allDone', {}, {timeout: 4000})).toBeTruthy();
  await choosing;
  expect(leavingBlocked()).toBe(true);
});

it('lets the screen be left again when the picked file is refused', async () => {
  fileText = 'not a backup';
  await renderInApp(<ExistingUserScreen />);
  await chooseFile();
  expect(leavingBlocked()).toBe(false);
  expect(screen.getByLabelText('common.goBack')).toBeTruthy();
});

// A-480 (R6): the All done list printed "Spent 20005"; counts are grouped the reader's way, as the kept-data
// dialog is (I-450).
it('groups the restored counts', async () => {
  fileText = JSON.stringify(seedBackup(1200));
  await renderInApp(<ExistingUserScreen />);
  await chooseFile();

  expect(screen.getByText('1,200')).toBeTruthy();
  expect(screen.queryByText('1200')).toBeNull();
});

// E-004 (25 Dec run, IMP-098): a row was two texts ("Spent", then "1,200"), so TalkBack and VoiceOver stopped
// on the bare number. A row is one stop that says its name and its count, as a figure line does.
it('reads each restored row as one stop, its name and its count together', async () => {
  fileText = JSON.stringify(seedBackup(1200));
  await renderInApp(<ExistingUserScreen />);
  await chooseFile();
  expect(await screen.findByText('existingUser.allDone', {}, {timeout: 4000})).toBeTruthy();

  const spent = screen.getByLabelText('existingUser.restoreSpent, 1,200');
  expect(spent.props['accessible']).toBe(true);
  // A row with no count says its name alone, never a count that is not shown.
  expect(screen.getByLabelText('existingUser.syncProfile').props['accessible']).toBe(true);
});
