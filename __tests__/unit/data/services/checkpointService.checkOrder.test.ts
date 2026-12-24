/**
 * Ruling A1 (fix run F1): a check opened to edit keeps when it was made, so
 * the rows of its day made after it still count after it, and neither the
 * preview nor the saved gap may count them as found by the check.
 */
import {acceptCheckpoint, previewCheckpoint, reviseCheckpoint} from '../../../../src/data/services/checkpointService';
import {createTransfer} from '../../../../src/data/services/transferService';
import {getAccountBalance, getAccountCounts} from '../../../../src/data/services/netWorthService';
import {seedAccounts} from '../../../harness/accountsSeed';

const D = '2026-11-10';
const at = (hour: number) => new Date(2026, 10, 10, hour).getTime();

afterEach(() => jest.useRealTimers());

it('editing a check made before a move of its day finds the gap against the balance when it was made', async () => {
  jest.useFakeTimers({now: at(8), advanceTimers: true});
  const seed = await seedAccounts(); // bank 5,000
  jest.setSystemTime(at(9));
  const {id} = await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: D, note: ''});
  jest.setSystemTime(at(10));
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.cash,
    amount: 1000,
    date: D,
    note: '',
  });
  jest.setSystemTime(at(11));
  // The count was 4,900 at 09:00: 100 less than the 5,000 there was then.
  expect(await previewCheckpoint(seed.userId, seed.bank, 4900, D, id)).toEqual({
    derived: 5000,
    gap: -100,
    madeOnItsDay: true,
  });
  expect(await reviseCheckpoint(seed.userId, id, {balance: 4900, date: D})).toEqual({gap: -100});
  expect((await getAccountCounts(seed.userId, seed.bank)).map(c => c.gap)).toEqual([-100]);
  expect((await getAccountBalance(seed.userId, seed.bank, D)).balance).toBe(3900);
});
