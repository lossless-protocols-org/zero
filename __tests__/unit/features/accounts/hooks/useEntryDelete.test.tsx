/**
 * The undo strip names a row deleted from an account's list as the row shows
 * it (fix run F1: F46 A-009, owner ruling C11; F47 A-058 I-075, ruling C12):
 * a money in with no note by its category, never "Deleted '' ₹1,000"; a move
 * by its note, else by its two ends, the same from either account and from
 * Edit move. Real LokiJS database.
 */
import React from 'react';
import {Pressable, Text} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {useEntryDelete} from '../../../../../src/features/accounts/hooks/useEntryDelete';
import {getAccountEntries, type AccountEntry} from '../../../../../src/data/services/netWorthService';
import {createTransfer} from '../../../../../src/data/services/transferService';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

const Delete = ({entry}: {entry: AccountEntry}) => {
  const remove = useEntryDelete();
  return (
    <Pressable accessibilityRole="button" onPress={() => remove(entry).catch(() => undefined)}>
      <Text>delete</Text>
    </Pressable>
  );
};

const DAY = '2026-11-12';
let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts(); // cash (default), bank HDFC
  setMockTranslations({
    'transaction.deleted': "Deleted '{{title}}' {{amount}}",
    'transaction.undoDeleting': "Undo deleting '{{title}}' {{amount}}",
    'transaction.moveName': '{{from}} → {{to}}',
    'accounts.cash': 'Cash',
  });
});
afterEach(() => setMockTranslations({}));

const entryOn = async (accountId: string, id: string): Promise<AccountEntry> => {
  const entry = (await getAccountEntries(seed.userId, accountId, null, '2026-11-30')).find(e => e.id === id);
  if (!entry) {
    throw new Error(`no entry ${id}`);
  }
  return entry;
};

const deleteFromList = async (entry: AccountEntry) => {
  await renderInApp(<Delete entry={entry} />);
  await fireEvent.press(screen.getByText('delete'));
};

it('names a money in with no note by its category in the undo strip', async () => {
  const salary = await services.createCategory('Salary', seed.userId, 'coins', '#224466', 'income');
  const id = await services.createIncome(seed.userId, {
    categoryId: salary,
    amount: 1000,
    date: DAY,
    note: '',
    accountId: seed.bank,
  });
  await deleteFromList(await entryOn(seed.bank, id));
  expect(await screen.findByText("Deleted 'Salary' ₹1,000")).toBeTruthy();
});

it('names a deleted move by its two ends, the same from either account', async () => {
  const id = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.cash,
    amount: 10000,
    date: DAY,
    note: '',
  });
  // Both ends are read first: unmounting the host writes the pending delete (it never drops it).
  const fromBank = await entryOn(seed.bank, id);
  const fromCash = await entryOn(seed.cash, id);
  await deleteFromList(fromBank);
  expect(await screen.findByText("Deleted 'HDFC → Cash' ₹10,000")).toBeTruthy();
  await screen.unmount();
  await deleteFromList(fromCash);
  expect(await screen.findByText("Deleted 'HDFC → Cash' ₹10,000")).toBeTruthy();
});

it('names a move with a note by its note', async () => {
  const id = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.cash,
    amount: 500,
    date: DAY,
    note: 'Rent float',
  });
  await deleteFromList(await entryOn(seed.bank, id));
  expect(await screen.findByText("Deleted 'Rent float' ₹500")).toBeTruthy();
});
