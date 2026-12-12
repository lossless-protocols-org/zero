/**
 * Every row of an account or a person can be reached (audit 2026-11-29 H4,
 * thesis P7: the record can be corrected). The screen lists the period; the
 * rows before it are read when asked for, each with what it did, and stay
 * read (and fresh) after a write. A row on the day before the period, late
 * in the evening, is in exactly one of the two lists. A priced account lists
 * since the start already, so it has nothing older to ask for.
 */
import {act, waitFor} from '@testing-library/react-native';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import {createDebt} from '../../../../../src/data/services/debtService';
import {useAccountDetail} from '../../../../../src/features/accounts/hooks/useAccountDetail';
import {formatDate, shiftIsoDay} from '../../../../../src/domain/dates';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderHookInApp} from '../../../../harness/render';
import * as services from '../../../../harness/services';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const today = formatDate(undefined);
// The month starts on the 1st by default: the period is this calendar month.
const seam = shiftIsoDay(`${today.slice(0, 7)}-01`, -1);
const longAgo = shiftIsoDay(seam, -40);
const ids = (rows: ReadonlyArray<{entry: {id: string}}> | null | undefined) => (rows ?? []).map(row => row.entry.id);

it('a person: rows before the period are read when asked for, newest first, each in one list', async () => {
  const seed = await seedAccounts();
  const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
  const now = await createDebt(seed.userId, 300, '', asha, `${today}T10:00:00`, 'Lend', {accountId: seed.bank});
  const lateOnSeam = await createDebt(seed.userId, 200, '', asha, `${seam}T23:30:00`, 'Lend', {accountId: seed.bank});
  const old = await createDebt(seed.userId, 1000, '', asha, `${longAgo}T09:00:00`, 'Lend', {accountId: seed.bank});
  const {result} = await renderHookInApp(() => useAccountDetail({debtorId: asha}));
  await waitFor(() => expect(result.current.view).not.toBeNull());
  expect(ids(result.current.view?.entries)).toEqual([now]);
  expect(result.current.view?.older).toBeNull();
  expect(result.current.canShowOlder).toBe(true);
  await act(async () => result.current.showOlder());
  await waitFor(() => expect(result.current.view?.older).not.toBeNull());
  expect(ids(result.current.view?.older)).toEqual([lateOnSeam, old]);
  expect(ids(result.current.view?.entries)).toEqual([now]);
  // Lends: money to them, +200 and +1,000 on their balance.
  expect(result.current.view?.older?.map(row => row.effect)).toEqual([200, 1000]);
});

it('an account: older rows and counts with their gaps, kept fresh after a write', async () => {
  const seed = await seedAccounts(); // HDFC 5,000 from the start
  const tea = await services.createExpense(seed.userId, 'Tea', 50, '', seed.snacks, `${seam}T23:30:00`, {
    accountId: seed.bank,
  });
  const count = await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4900, date: longAgo, note: ''});
  const {result} = await renderHookInApp(() => useAccountDetail({accountId: seed.bank}));
  await waitFor(() => expect(result.current.view).not.toBeNull());
  expect(result.current.view?.entries).toEqual([]);
  await act(async () => result.current.showOlder());
  await waitFor(() => expect(result.current.view?.older).not.toBeNull());
  expect(ids(result.current.view?.older)).toEqual([tea, count.id]);
  // The tea took 50; the count found 4,900 against 5,000.
  expect(result.current.view?.older?.map(row => row.effect)).toEqual([-50, -100]);
  await act(async () => services.deleteExpenseById(tea));
  await waitFor(() => expect(ids(result.current.view?.older)).toEqual([count.id]));
});

it('a priced account lists since the start, so there is nothing older to ask for', async () => {
  const seed = await seedAccounts();
  const {result} = await renderHookInApp(() => useAccountDetail({accountId: seed.fund}));
  await waitFor(() => expect(result.current.view).not.toBeNull());
  expect(result.current.canShowOlder).toBe(false);
});

// F129, account half: "Earlier entries" is offered only when a row or a check is dated on or before
// the day before the period; with only this month's rows there is nothing to ask for.
it('an account offers no Earlier entries when nothing is dated before the period, and does once something is', async () => {
  const seed = await seedAccounts();
  await services.createExpense(seed.userId, 'Tea', 50, '', seed.snacks, `${today}T08:00:00`, {accountId: seed.bank});
  const {result} = await renderHookInApp(() => useAccountDetail({accountId: seed.bank}));
  await waitFor(() => expect(result.current.view).not.toBeNull());
  expect(result.current.canShowOlder).toBe(false);
  await act(async () => {
    await services.createExpense(seed.userId, 'Late tea', 30, '', seed.snacks, `${seam}T23:30:00`, {
      accountId: seed.bank,
    });
  });
  await waitFor(() => expect(result.current.canShowOlder).toBe(true));
});
