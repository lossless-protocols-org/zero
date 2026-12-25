/**
 * What the restore card and the lines around it say in each state (audit 2026-12-24). Mounted on
 * the real store and database; the picker, the file read and the native decrypt are stand-ins.
 * - B125: a free user was told about accounts, moves and repeating entries, which Free does not show.
 * - B126: a file picked on the card while a locked backup waited left that backup's passphrase form up.
 * - B127: a restore that failed while writing left the card on "Restoring…".
 * - B129: a locked second file showed the passphrase field with no word on why.
 * - B130: a file just over the limit was refused as "25 MB … up to 25 MB".
 * - B134: a second tap that reached the picker was shown as a failed restore.
 */
import {act, fireEvent, screen} from '@testing-library/react-native';
import {Keyboard, ScrollView, StyleSheet, TextInput, View, type KeyboardEvent} from 'react-native';
import RNFS from 'react-native-fs';
import {pick} from '@react-native-documents/picker';
import {usePreventRemove} from '@react-navigation/native';
import {ExistingUserScreen} from '../../../../../src/features/onboarding/screens/ExistingUserScreen';
import {useExistingUser} from '../../../../../src/features/onboarding/screens/ExistingUserScreen/useExistingUser';
import {MAX_IMPORT_BYTES} from '../../../../../src/data/backup/import/loadBackupFile';
import {resetDialogs} from '../../../../harness/mocks/dialogs';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderHookInApp, renderInApp, themeColors} from '../../../../harness/render';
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
// The picker with its own error helpers (src/errors.ts of the package); jest.setup.js stubs `pick` and `types` only.
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => []),
  types: {allFiles: 'public.item'},
  errorCodes: {OPERATION_CANCELED: 'OPERATION_CANCELED', IN_PROGRESS: 'ASYNC_OP_IN_PROGRESS'},
  isErrorWithCode: (error: unknown) => error instanceof Error && 'code' in error,
}));
jest.mock('../../../../../src/native/specs/NativeBackup', () => ({
  __esModule: true,
  default: {
    decrypt: async () => {
      if (mockRefusal !== null) {
        throw Object.assign(new Error(mockRefusal), {code: mockRefusal});
      }
      return mockOpened;
    },
  },
}));

const BACKUP_JSON = JSON.stringify(seedBackup(3));
const mockOpened = BACKUP_JSON;
/** The code the native decrypt refuses with, or null when it opens the file. */
let mockRefusal: string | null = null;
/** The first bytes of an encrypted backup, as base64. */
const LOCKED = 'WkVST0JBSwEB';

type Picked = Awaited<ReturnType<typeof pick>>;
/** The next picked file: JSON text, or an encrypted backup when `text` is null. */
const pickFile = (name: string, text: string | null, size = 2048) => {
  // Safe: only the fields the hook reads.
  jest.mocked(pick).mockResolvedValue([{uri: `file:///b/${name}`, name, size, error: null}] as unknown as Picked);
  jest.mocked(RNFS.readFile).mockImplementation(async (_path: string, encoding?: string) => {
    if (text === null) {
      if (encoding !== 'base64') {
        throw new Error('Invalid continuation byte');
      }
      return LOCKED;
    }
    return encoding === 'base64' ? Buffer.from(text, 'utf8').toString('base64') : text;
  });
};

const importService = () =>
  require('../../../../../src/data/services/importService') as typeof import('../../../../../src/data/services/importService');

beforeEach(() => {
  resetDialogs();
  resetEntitlement();
  pickFile('zero-backup.json', BACKUP_JSON);
});
afterEach(() => {
  mockRefusal = null;
  setMockTranslations({});
  jest.restoreAllMocks();
});

const done = () => screen.findByText('existingUser.allDone', {}, {timeout: 4000});

describe('B125: the notes about what the restore changed', () => {
  const NOTES = {
    accounts: 'existingUser.recoveredAccounts',
    entries: 'existingUser.reassignedEntries',
    transfers: 'existingUser.leftOutTransfers',
    rules: 'existingUser.leftOutRules',
  };
  const restoreDamaged = async () => {
    const real = importService().importAllData;
    jest.spyOn(importService(), 'importAllData').mockImplementationOnce(async (...args) => {
      const out = await real(...args);
      return {
        ...out,
        stats: {
          ...out.stats,
          autoCreatedAccounts: 1,
          reassignedToDefaultAccount: 2,
          rejectedTransfers: 1,
          rejectedRules: 1,
          rejectedRefunds: 1,
        },
      };
    });
    await renderInApp(<ExistingUserScreen />);
    await fireEvent.press(screen.getByText('existingUser.tapToSelect'));
    expect(await done()).toBeTruthy();
  };

  it('Free: nothing about accounts, moves or repeating entries; refunds are still told', async () => {
    await restoreDamaged();
    for (const key of Object.values(NOTES)) {
      expect(screen.queryByText(key)).toBeNull();
    }
    expect(screen.getByText('existingUser.leftOutRefunds')).toBeTruthy();
  });

  it('Pro: every note is told', async () => {
    setEntitlement({state: 'subscribed'});
    await restoreDamaged();
    for (const key of Object.values(NOTES)) {
      expect(screen.getByText(key)).toBeTruthy();
    }
  });
});

it('B127: a restore that fails while writing says so on the card, not "Restoring…"', async () => {
  jest.spyOn(importService(), 'importAllData').mockRejectedValueOnce(new Error('disk full'));
  await renderInApp(<ExistingUserScreen />);
  await fireEvent.press(screen.getByText('existingUser.tapToSelect'));

  expect(await screen.findByText('existingUser.syncFailed')).toBeTruthy();
  expect(screen.getByText('zero-backup.json')).toBeTruthy();
  expect(screen.queryByText('existingUser.restoring')).toBeNull();
  const line = screen.getByText('existingUser.syncError');
  expect(StyleSheet.flatten(line.props['style']).color).toBe((await themeColors()).error);
});

describe('a locked backup', () => {
  it('B126: a JSON backup picked on the card puts the locked one down', async () => {
    pickFile('zero-backup-2026-11-11-a1b2.zbak', null);
    await renderInApp(<ExistingUserScreen />);
    await fireEvent.press(screen.getByText('existingUser.tapToSelect'));
    expect(await screen.findByText('existingUser.unlock')).toBeTruthy();

    pickFile('base-v6.json', BACKUP_JSON);
    // The locked card has no "Tap to select file" line (S-001); it is still the picker.
    await fireEvent.press(screen.getByText('existingUser.enterPassphrase'));

    expect(await done()).toBeTruthy();
    expect(screen.queryByText('existingUser.unlock')).toBeNull();
    expect(screen.queryByText('existingUser.passphraseLabel')).toBeNull();
  });

  it('B126: a pick that is cancelled leaves the locked one waiting', async () => {
    pickFile('zero-backup-2026-11-11-a1b2.zbak', null);
    const {result} = await renderHookInApp(() => useExistingUser());
    await act(() => result.current.importData());
    expect(result.current.needsPassphrase).toBe(true);

    jest.mocked(pick).mockRejectedValueOnce(Object.assign(new Error('cancelled'), {code: 'OPERATION_CANCELED'}));
    await act(() => result.current.importData());
    expect(result.current.needsPassphrase).toBe(true);
    expect(result.current.uploadMessage).toBe('existingUser.enterPassphrase');
  });

  // S-014 (run 2026-12-25, iPhone 17 simulator) narrowed B129 and F17: with the first file's
  // "Restored" card and "All done" list left around the new file's passphrase form, the screen read
  // as two files at once, with two file buttons and Continue on. While the locked file waits the
  // screen is the locked card alone; the finished restore is kept and comes back if it is put down.
  describe('picked after a finished restore (B129, S-014)', () => {
    const restoredThenLocked = async () => {
      await renderInApp(<ExistingUserScreen />);
      await fireEvent.press(screen.getByText('existingUser.tapToSelect'));
      expect(await done()).toBeTruthy();
      pickFile('zero-backup-2026-11-11-a1b2.zbak', null);
      await fireEvent.press(screen.getByText('existingUser.chooseDifferent'));
      expect(await screen.findByText('existingUser.unlock')).toBeTruthy();
    };
    const leavingBlocked = () => jest.mocked(usePreventRemove).mock.calls.at(-1)?.[0];
    const nothingOfTheFirstFile = () => {
      expect(screen.queryByText('zero-backup.json')).toBeNull();
      expect(screen.queryByText('existingUser.restored')).toBeNull();
      expect(screen.queryByText('existingUser.allDone')).toBeNull();
      expect(screen.queryByText('existingUser.syncCategories')).toBeNull();
      expect(screen.queryByText('existingUser.chooseDifferent')).toBeNull();
      expect(screen.getByRole('button', {name: 'common.continue'})).toBeDisabled();
    };

    it('the screen says why it asks for a passphrase, once, and shows nothing of the first file', async () => {
      await restoredThenLocked();
      expect(screen.getAllByText('existingUser.enterPassphrase')).toHaveLength(1);
      nothingOfTheFirstFile();
      // One way to another file, as when the locked file is the first one picked (S-001).
      expect(screen.getByText('existingUser.chooseAnother')).toBeTruthy();
      expect(screen.queryByText('existingUser.tapToSelect')).toBeNull();
    });

    it('the first restore is written all the same: the screen still cannot be left (F02)', async () => {
      await restoredThenLocked();
      expect(leavingBlocked()).toBe(true);
      expect(screen.queryByLabelText('common.goBack')).toBeNull();
    });

    it('a wrong passphrase does not bring the first file back', async () => {
      await restoredThenLocked();
      mockRefusal = 'wrongPassphrase';
      await fireEvent.changeText(screen.getByLabelText('existingUser.passphraseLabel'), 'wrong');
      await fireEvent.press(screen.getByText('existingUser.unlock'));
      expect(await screen.findByText('existingUser.wrongPassphrase')).toBeTruthy();
      nothingOfTheFirstFile();
    });

    it('"Choose another file" puts the locked one down: the finished restore and Continue are back (F17)', async () => {
      await restoredThenLocked();
      await fireEvent.press(screen.getByText('existingUser.chooseAnother'));
      expect(screen.getByText('zero-backup.json')).toBeTruthy();
      expect(screen.getByText('existingUser.restored')).toBeTruthy();
      expect(screen.getByText('existingUser.allDone')).toBeTruthy();
      expect(screen.getByText('existingUser.chooseDifferent')).toBeTruthy();
      expect(screen.queryByText('existingUser.unlock')).toBeNull();
      expect(screen.getByRole('button', {name: 'common.continue'})).not.toBeDisabled();
    });

    it('opened and consented to, the card names the new file', async () => {
      await restoredThenLocked();
      await fireEvent.changeText(screen.getByLabelText('existingUser.passphraseLabel'), 'right');
      await fireEvent.press(screen.getByText('existingUser.unlock'));
      expect(await screen.findByText('zero-backup-2026-11-11-a1b2.zbak', {}, {timeout: 4000})).toBeTruthy();
      expect(await done()).toBeTruthy();
      expect(screen.getByRole('button', {name: 'common.continue'})).not.toBeDisabled();
    });
  });

  it('picked first, the card says it once', async () => {
    pickFile('zero-backup-2026-11-11-a1b2.zbak', null);
    await renderInApp(<ExistingUserScreen />);
    await fireEvent.press(screen.getByText('existingUser.tapToSelect'));
    expect(await screen.findByText('existingUser.unlock')).toBeTruthy();
    expect(screen.getAllByText('existingUser.enterPassphrase')).toHaveLength(1);
  });

  // S-001 (run 2026-12-25, iPhone): the locked card still said "Tap to select file" under its
  // locked message and kept the upload icon, the wrong-passphrase line sat between the card and
  // the "Passphrase" label, and "Open backup" was 4 under the field.
  describe('S-001', () => {
    const lockedCard = async () => {
      pickFile('zero-backup-2026-11-11-a1b2.zbak', null);
      await renderInApp(<ExistingUserScreen />);
      await fireEvent.press(screen.getByText('existingUser.tapToSelect'));
      expect(await screen.findByText('existingUser.unlock')).toBeTruthy();
    };
    const field = () => screen.getByLabelText('existingUser.passphraseLabel');

    it('the locked card does not also say "Tap to select file"', async () => {
      await lockedCard();
      expect(screen.queryByText('existingUser.tapToSelect')).toBeNull();
      // Choose another file puts it down, and the card asks for a file again.
      await fireEvent.press(screen.getByText('existingUser.chooseAnother'));
      expect(screen.getByText('existingUser.tapToSelect')).toBeTruthy();
    });

    it('a wrong passphrase is said under the field, as its error, and once', async () => {
      // Read first: it draws a tree of its own.
      const colors = await themeColors();
      await lockedCard();
      mockRefusal = 'wrongPassphrase';
      await fireEvent.changeText(field(), 'wrong');
      await fireEvent.press(screen.getByText('existingUser.unlock'));

      const line = await screen.findByText('existingUser.wrongPassphrase');
      expect(screen.getAllByText('existingUser.wrongPassphrase')).toHaveLength(1);
      // The field's own error: its hint when read aloud, its border in the error colour.
      expect(field().props['accessibilityHint']).toBe('existingUser.wrongPassphrase');
      expect(StyleSheet.flatten(line.props['style']).color).toBe(colors.error);
      // The card still says the backup is locked, and the form stays up for another try.
      expect(screen.getAllByText('existingUser.enterPassphrase')).toHaveLength(1);
      expect(screen.getByText('existingUser.unlock')).toBeTruthy();
    });

    it('"Open backup" stands clear of the field', async () => {
      await lockedCard();
      expect(StyleSheet.flatten(screen.getByTestId('open-backup-row').props['style'])).toMatchObject({marginTop: 15});
    });
  });

  // S-012 (run 2026-12-25, iPhone 17 simulator): after a wrong passphrase the error line pushed
  // "Open backup" down; with the keyboard up again, the disabled Continue pinned above it covered
  // all but a strip of the button, and a tap there did nothing. The screen now names the button's
  // row to its form, which keeps it in sight with the field (FormScroll.test.tsx has the rule).
  // Where the scroll lands is for the device run.
  it('S-012: with the keyboard up after a wrong passphrase, "Open backup" is scrolled clear of Continue', async () => {
    const shown: ((event: KeyboardEvent) => void)[] = [];
    jest.spyOn(Keyboard, 'addListener').mockImplementation((type, listener) => {
      if (type === 'keyboardDidShow') {
        shown.push(listener as (event: KeyboardEvent) => void); // the one event this test sends
      }
      return {remove: jest.fn()} as unknown as ReturnType<typeof Keyboard.addListener>; // only remove() is called
    });
    pickFile('zero-backup-2026-11-11-a1b2.zbak', null);
    await renderInApp(<ExistingUserScreen />);
    await fireEvent.press(screen.getByText('existingUser.tapToSelect'));
    expect(await screen.findByText('existingUser.unlock')).toBeTruthy();
    const [scroll] = screen.container.queryAll(node => node.type === 'RCTScrollView');
    if (!scroll) {
      throw new Error('no ScrollView');
    }
    await fireEvent.layout(scroll, {height: 700, width: 402});

    // The wrong passphrase is refused with the keyboard down: the error line is under the field.
    mockRefusal = 'wrongPassphrase';
    await fireEvent.changeText(screen.getByLabelText('existingUser.passphraseLabel'), 'wrong');
    await fireEvent.press(screen.getByText('existingUser.unlock'));
    expect(await screen.findByText('existingUser.wrongPassphrase')).toBeTruthy();

    // Jest has no layout: the field is at 354 (46 tall) and the button's row at 520 (48 tall).
    type Measured = (x: number, y: number, w: number, h: number) => void;
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({
      measureLayout: (_to: unknown, measuredAt: Measured) => measuredAt(0, 354, 354, 46),
    } as unknown as ReturnType<typeof TextInput.State.currentlyFocusedInput>); // only measureLayout is called
    // Jest's View is a class with a stand-in measureLayout; the types describe the real, function one.
    const viewClass = View as unknown as {prototype: {measureLayout: (to: unknown, done: Measured) => void}};
    jest.spyOn(viewClass.prototype, 'measureLayout').mockImplementation(function (
      this: {props: {testID?: string}},
      _to: unknown,
      measuredAt: Measured,
    ) {
      if (this.props.testID === 'open-backup-row') {
        measuredAt(0, 520, 354, 48);
      }
    });
    jest.spyOn(global, 'requestAnimationFrame').mockImplementation(frame => {
      frame(0);
      return 0;
    });
    const scrolled = jest.spyOn(ScrollView.prototype, 'scrollTo');
    scrolled.mockClear();

    // The field is tapped again: the frame shrinks above the keyboard, then the keyboard reports.
    await fireEvent.layout(scroll, {height: 480, width: 402});
    await act(() => shown.forEach(listener => listener({endCoordinates: {height: 336}} as KeyboardEvent))); // only the height is read
    // The button's foot and 8 under it, less the 480 in sight. The field's own rule stops short of
    // it (354 + 46 + 60 at jest's text size 2 = 520, a scroll of 40): the button stayed covered.
    expect(scrolled).toHaveBeenLastCalledWith({y: 520 + 48 + 8 - 480, animated: true});
  });
});

it('B130: a file one byte over the limit is not said to be as big as the limit', async () => {
  setMockTranslations({'existingUser.fileTooLarge': 'is {{sizeMb}} MB, up to {{maxMb}} MB'});
  pickFile('big.json', BACKUP_JSON, MAX_IMPORT_BYTES + 1);
  const {result} = await renderHookInApp(() => useExistingUser());
  await act(() => result.current.importData());
  expect(result.current.uploadError).toBe('is 25.1 MB, up to 25 MB');

  pickFile('bigger.json', BACKUP_JSON, Math.floor(25.3 * 1024 * 1024));
  await act(() => result.current.importData());
  expect(result.current.uploadError).toBe('is 25.3 MB, up to 25 MB');

  pickFile('video.mp4', BACKUP_JSON, 100 * 1024 * 1024);
  await act(() => result.current.importData());
  expect(result.current.uploadError).toBe('is 100 MB, up to 25 MB');
});

it('B134: a second tap while the picker is open opens no second picker and is not a failed restore', async () => {
  let hand: (files: Picked) => void = () => undefined;
  jest
    .mocked(pick)
    .mockReset()
    .mockImplementationOnce(() => new Promise<Picked>(resolve => (hand = resolve)))
    // What the picker does with a call while one is open (PromiseWrapper.kt, ASYNC_OP_IN_PROGRESS).
    .mockRejectedValue(Object.assign(new Error('previous promise did not settle'), {code: 'ASYNC_OP_IN_PROGRESS'}));
  const {result} = await renderHookInApp(() => useExistingUser());

  let first: Promise<void> = Promise.resolve();
  await act(async () => {
    first = result.current.importData();
    await result.current.importData();
  });
  expect(pick).toHaveBeenCalledTimes(1);
  expect(result.current.syncError).toBeNull();
  expect(result.current.uploadMessage).toBe('existingUser.chooseFile');

  await act(async () => {
    // Safe: only the fields the hook reads.
    hand([{uri: 'file:///b/zero-backup.json', name: 'zero-backup.json', size: 2048, error: null}] as unknown as Picked);
    await first;
  });
  expect(result.current.isSyncComplete).toBe(true);
});
