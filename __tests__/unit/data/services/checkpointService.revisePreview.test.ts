/**
 * Audit 2026-12-24, B106 to B108: what Check balance shows for a check opened
 * to edit is what the save keeps (one working, the edited check left out of
 * the record it is measured against); it says when a later check of the day
 * still stands over it; and it says when rows dated on its day count after it.
 * Figures are worked by hand. Real LokiJS database.
 */
import {acceptCheckpoint, previewCheckpoint, reviseCheckpoint} from '../../../../src/data/services/checkpointService';
import {createAccount} from '../../../../src/data/services/accountService';
import {createExpense} from '../../../../src/data/services/expenseService';
import {getAccountBalance, getAccountCounts} from '../../../../src/data/services/netWorthService';
import type {IsoDay} from '../../../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';

// a two-digit day always makes a YYYY-MM-DD day
const dec = (day: number) => `2026-12-${String(day).padStart(2, '0')}` as IsoDay;
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();

let seed: AccountsSeed;
/** A held account with 50,000 as of 30 Nov, made on 12 Dec. */
const testAccount = () =>
  createAccount(seed.userId, {
    name: 'Test R',
    type: 'bank',
    openingBalance: 50000,
    openingDate: '2026-11-30',
    icon: 'landmark',
    color: '#224466',
  });
const check = (accountId: string, balance: number, day: number) =>
  acceptCheckpoint(seed.userId, {accountId, balance, date: dec(day), note: ''});

beforeEach(async () => {
  jest.useFakeTimers({now: at(12, 8), advanceTimers: true});
  seed = await seedAccounts();
});
afterEach(() => jest.useRealTimers());

describe('B106: the preview of an edited check is the gap the save keeps', () => {
  it('moved to a later day with the same count: still 5,000 less than the record', async () => {
    const account = await testAccount();
    const {id, gap} = await check(account, 45000, 1);
    expect(gap).toBe(-5000);
    const shown = await previewCheckpoint(seed.userId, account, 45000, dec(10), id);
    expect(shown).toMatchObject({derived: 50000, gap: -5000});
    expect(await reviseCheckpoint(seed.userId, id, {balance: 45000, date: dec(10)})).toEqual({gap: shown.gap});
    expect((await getAccountCounts(seed.userId, account)).filter(c => c.id === id).map(c => c.gap)).toEqual([-5000]);
  });

  it('moved to an earlier day, past a spend', async () => {
    const account = await testAccount();
    await createExpense(seed.userId, 'rent', 1000, '', seed.snacks, `${dec(5)}T09:00:00`, {accountId: account});
    const {id} = await check(account, 48500, 8); // the record says 49,000
    const shown = await previewCheckpoint(seed.userId, account, 48500, dec(3), id);
    expect(shown).toMatchObject({derived: 50000, gap: -1500});
    expect(await reviseCheckpoint(seed.userId, id, {balance: 48500, date: dec(3)})).toEqual({gap: shown.gap});
  });

  it('moved before the "as of" day it becomes the starting count, in the preview as in the save', async () => {
    const account = await testAccount();
    const {id} = await check(account, 45000, 1);
    const shown = await previewCheckpoint(seed.userId, account, 45000, '2026-11-20', id);
    expect(shown).toMatchObject({gap: 0, starting: true});
    expect(await reviseCheckpoint(seed.userId, id, {balance: 45000, date: '2026-11-20'})).toEqual({gap: 0});
  });

  it('the only check, moved to the "as of" day: not a starting count held back by itself', async () => {
    const account = await testAccount();
    const {id} = await check(account, 45000, 1);
    const shown = await previewCheckpoint(seed.userId, account, 45000, '2026-11-30', id);
    expect(await reviseCheckpoint(seed.userId, id, {balance: 45000, date: '2026-11-30'})).toEqual({gap: shown.gap});
  });
});

describe('B107: an older check edited onto a day with a newer check', () => {
  it('says the newer check still stands, and the balance stays the newer count', async () => {
    const account = await testAccount();
    const older = await check(account, 45000, 1);
    jest.setSystemTime(at(12, 9));
    await check(account, 44000, 12);
    const shown = await previewCheckpoint(seed.userId, account, 46000, dec(12), older.id);
    expect(shown.setAside).toBe(true);
    await reviseCheckpoint(seed.userId, older.id, {balance: 46000, date: dec(12)});
    expect((await getAccountBalance(seed.userId, account, dec(12))).balance).toBe(44000);
  });

  it('a newer check edited onto an older one stands, and is not said to be set aside', async () => {
    const account = await testAccount();
    await check(account, 45000, 1);
    jest.setSystemTime(at(12, 9));
    const newer = await check(account, 44000, 12);
    const shown = await previewCheckpoint(seed.userId, account, 46000, dec(1), newer.id);
    expect(shown.setAside).toBeUndefined();
    await reviseCheckpoint(seed.userId, newer.id, {balance: 46000, date: dec(1)});
    expect((await getAccountBalance(seed.userId, account, dec(12))).balance).toBe(46000);
  });

  it('a new check is made last, so never set aside', async () => {
    const account = await testAccount();
    await check(account, 45000, 12);
    expect((await previewCheckpoint(seed.userId, account, 46000, dec(12))).setAside).toBeUndefined();
  });
});

describe('B108: whether rows dated on the check day count after it', () => {
  it('a new check for today: they do', async () => {
    const account = await testAccount();
    expect((await previewCheckpoint(seed.userId, account, 49000, dec(12))).madeOnItsDay).toBe(true);
  });

  it('a new check for an earlier day: they do not', async () => {
    const account = await testAccount();
    expect((await previewCheckpoint(seed.userId, account, 49000, dec(11))).madeOnItsDay).toBeUndefined();
  });

  it('an edited check keeps when it was made', async () => {
    const account = await testAccount();
    const {id} = await check(account, 49000, 12);
    jest.setSystemTime(at(14, 9));
    expect((await previewCheckpoint(seed.userId, account, 49000, dec(12), id)).madeOnItsDay).toBe(true);
    expect((await previewCheckpoint(seed.userId, account, 49000, dec(14), id)).madeOnItsDay).toBeUndefined();
  });
});
