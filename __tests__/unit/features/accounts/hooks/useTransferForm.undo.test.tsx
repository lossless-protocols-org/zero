/**
 * Edit move > Delete names the move in the undo strip as its row shows it
 * (fix run F1: F47 A-058 I-075, owner ruling C12): by its note, else by its
 * two ends ("HDFC → Cash"), the same words as the account list's swipe.
 * Real LokiJS database.
 */
import React from 'react';
import {Pressable, Text} from 'react-native';
import {fireEvent, screen, waitFor} from '@testing-library/react-native';
import {createTransfer} from '../../../../../src/data/services/transferService';
import {useTransferForm} from '../../../../../src/features/accounts/hooks/useTransferForm';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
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

const EditMove = ({id}: {id: string}) => {
  const form = useTransferForm(id, {});
  return form.from ? (
    <Pressable accessibilityRole="button" onPress={() => form.remove().catch(() => undefined)}>
      <Text>delete</Text>
    </Pressable>
  ) : null;
};

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  setMockTranslations({
    'transaction.deleted': "Deleted '{{title}}' {{amount}}",
    'transaction.moveName': '{{from}} → {{to}}',
    'accounts.cash': 'Cash',
  });
});
afterEach(() => setMockTranslations({}));

const deleteMove = async (note: string) => {
  const id = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.cash,
    amount: 10000,
    date: '2026-11-12',
    note,
  });
  await renderInApp(<EditMove id={id} />);
  await waitFor(() => expect(screen.getByText('delete')).toBeTruthy());
  await fireEvent.press(screen.getByText('delete'));
};

it('names a deleted move by its two ends, as the account list does', async () => {
  await deleteMove('');
  expect(await screen.findByText("Deleted 'HDFC → Cash' ₹10,000")).toBeTruthy();
});

it('names a deleted move with a note by its note', async () => {
  await deleteMove('Rent float');
  expect(await screen.findByText("Deleted 'Rent float' ₹10,000")).toBeTruthy();
});
