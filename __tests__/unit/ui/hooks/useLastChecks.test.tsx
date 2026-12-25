/**
 * The day each account in a list was last checked, read as the account's own
 * screen reads it (F122, ruling A7: an opening balance is not a check). Real
 * store and LokiJS database.
 */
import {waitFor} from '@testing-library/react-native';
import {createAccount} from '../../../../src/data/services/accountService';
import {acceptCheckpoint} from '../../../../src/data/services/checkpointService';
import {getNetWorth} from '../../../../src/data/services/netWorthService';
import {useLastChecks} from '../../../../src/ui/hooks/useLastChecks';
import {formatDate, shiftIsoDay} from '../../../../src/domain/dates';
import {clearErrorLog, getErrorLog} from '../../../../src/platform/errorLog';
import type {IsoDay} from '../../../../src/domain/types';
import {seedAccounts} from '../../../harness/accountsSeed';
import {renderHookInApp} from '../../../harness/render';

const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD

it('says never for an opening balance, the day for a check, and never reads an account nothing anchors', async () => {
  const seed = await seedAccounts();
  const opened = await createAccount(seed.userId, {
    name: 'Savings',
    type: 'bank',
    openingBalance: 2000,
    openingDate: shiftIsoDay(today, -2),
    icon: 'landmark',
    color: '',
  });
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5100, date: today, note: ''});
  const {accounts} = await getNetWorth(seed.userId, today);
  const byId = (id: string) => accounts.find(account => account.accountId === id);
  // The opening anchors the balance (the maths), but it is no check (the words).
  expect(byId(opened)?.anchorDate).toBe(shiftIsoDay(today, -2));

  const {result} = await renderHookInApp(() => useLastChecks(accounts));
  const lastCheckOf = (id: string) => {
    const account = byId(id);
    return account ? result.current(account) : 'absent';
  };
  // Never anchored: known at once, no read.
  expect(lastCheckOf(seed.fund)).toBeNull();
  await waitFor(() => expect(lastCheckOf(seed.bank)).toBe(today));
  expect(lastCheckOf(opened)).toBeNull();
});

// Review fix P4-11: one account whose read fails (deleted since the list was read) must not blank the
// last check of every other account; the failure goes to Diagnostics.
it('still shows the other accounts when one account cannot be read, and logs that one', async () => {
  clearErrorLog();
  const seed = await seedAccounts();
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5100, date: today, note: ''});
  const {accounts} = await getNetWorth(seed.userId, today);
  const bank = accounts.find(account => account.accountId === seed.bank);
  if (!bank) {
    throw new Error('the seeded bank is missing');
  }
  const gone = {...bank, accountId: 'deleted-since'};
  const listed = [gone, bank];

  const {result} = await renderHookInApp(() => useLastChecks(listed));
  await waitFor(() => expect(result.current(bank)).toBe(today));
  expect(result.current(gone)).toBeUndefined();
  expect(getErrorLog().map(entry => entry.message)).toEqual([expect.stringContaining('deleted-since')]);
});
