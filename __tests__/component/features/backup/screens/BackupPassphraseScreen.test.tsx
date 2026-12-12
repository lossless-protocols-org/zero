/**
 * A new passphrase for the automatic backup (P10): typed twice, then today's
 * backup is written again with it and the screen closes. A failure changes
 * nothing and says so.
 *
 * BK7 (design audit 2026-12): the passphrase fields have no placeholder (the
 * label stays, as the field's name), so they are found by label.
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import {BackupPassphraseScreen} from '../../../../../src/features/backup/screens/BackupPassphraseScreen';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {backUpNow} from '../../../../../src/pro/autoBackup';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/pro/autoBackup', () => ({backUpNow: jest.fn(async () => 'written')}));
const mockNative = {
  folder: jest.fn(async () => '{"state":"ok","volume":"phone","path":"Documents/zero","files":1}'),
  setPassphrase: jest.fn<Promise<void>, [string]>(),
};
jest.mock('../../../../../src/native/specs/NativeBackup', () => ({
  __esModule: true,
  get default() {
    return mockNative;
  },
}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const type = async (first: string, second: string) => {
  await fireEvent.changeText(screen.getByLabelText('autoBackup.passphraseLabel'), first);
  await fireEvent.changeText(screen.getByLabelText('autoBackup.passphraseAgainLabel'), second);
};

beforeEach(() => {
  resetDialogs();
  jest.mocked(backUpNow).mockClear();
  jest.mocked(goBack).mockClear();
  mockNative.setPassphrase.mockReset().mockResolvedValue(undefined);
});

it('is typed twice, then today’s backup is written again with it', async () => {
  await renderInApp(<BackupPassphraseScreen />);
  await settle();
  expect(screen.getByText('autoBackup.changePassphraseHint')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'autoBackup.save'})).toBeDisabled();
  await type('another long one', 'another long one');
  await fireEvent.press(screen.getByText('autoBackup.save'));
  await settle();
  expect(mockNative.setPassphrase).toHaveBeenCalledWith('another long one');
  expect(backUpNow).toHaveBeenCalledTimes(1);
  expect(goBack).toHaveBeenCalled();
});

it('a passphrase the phone could not keep is said, and the screen stays', async () => {
  mockNative.setPassphrase.mockRejectedValue(new Error('Keystore'));
  await renderInApp(<BackupPassphraseScreen />);
  await settle();
  await type('another long one', 'another long one');
  await fireEvent.press(screen.getByText('autoBackup.save'));
  await settle();
  expect(dialogsSaid()).toEqual(['error: autoBackup.failedSetup']);
  expect(backUpNow).not.toHaveBeenCalled();
  expect(goBack).not.toHaveBeenCalled();
});

// F24 (I-057): on iOS the focused "Passphrase again" field and Save sat under the keyboard in a
// plain ScrollView. The form scroll makes room for the keyboard and keeps Save pinned above it.
// With Save pinned, the form's KeyboardAvoidingView lifts the whole frame, so the scroll must not
// add iOS's own keyboard inset as well (F95a: the keyboard was counted twice).
it('lays its fields out in the keyboard-aware form scroll, with Save pinned above the keyboard', async () => {
  await renderInApp(<BackupPassphraseScreen />);
  await settle();
  const [page] = screen.container.queryAll(node => node.type === 'RCTScrollView');
  expect(page?.props['automaticallyAdjustKeyboardInsets']).toBe(false);
  expect(within(page ?? screen.container).getByLabelText('autoBackup.passphraseAgainLabel')).toBeTruthy();
  expect(within(screen.getByTestId('form-footer')).getByRole('button', {name: 'autoBackup.save'})).toBeTruthy();
});
