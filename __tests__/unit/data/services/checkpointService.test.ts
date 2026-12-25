/**
 * Checkpoints (schema v6, 3.0): an account's balance on a day. A balance and
 * its gap may be negative (a card), never NaN or absurd; the kind is one of
 * two; the account is the user's. Real LokiJS database.
 */
import {database} from '../../../../src/data/database/database';
import type {Checkpoint} from '../../../../src/data/database/models/Checkpoint';
import {defaultAccountId} from '../../../../src/data/database/defaultAccount';
import {
  acceptCheckpoint,
  CheckpointRuleError,
  createCheckpoint,
  deleteCheckpoint,
  previewCheckpoint,
  reviseCheckpoint,
  updateCheckpoint,
} from '../../../../src/data/services/checkpointService';
import {createAccount, updateAccount} from '../../../../src/data/services/accountService';
import {getAccountBalance, getAccountCounts} from '../../../../src/data/services/netWorthService';
import {toCheckpointKind} from '../../../../src/domain/accounts';
import type {IsoDay} from '../../../../src/domain/types';
import * as services from '../../../harness/services';

let userId = '';
let cash = '';

const input = (more: Partial<Parameters<typeof createCheckpoint>[1]> = {}) => ({
  accountId: cash,
  balance: -1200.5,
  date: '2026-11-08' as const,
  gap: -30.25,
  kind: 'adjustment' as const,
  note: 'statement',
  ...more,
});

const rule = async (write: Promise<unknown>): Promise<string> => {
  try {
    await write;
  } catch (error) {
    if (error instanceof CheckpointRuleError) {
      return error.rule;
    }
    throw error;
  }
  return 'accepted';
};

const stored = async () => (await database.get<Checkpoint>('checkpoints').query().fetch()).map(c => c._raw);

beforeEach(async () => {
  await services.deleteAllData();
  userId = await services.createUser('Asha', '');
  cash = defaultAccountId(userId);
});

it('records a balance, negative included', async () => {
  const id = await createCheckpoint(userId, input());
  expect(await stored()).toEqual([
    expect.objectContaining({
      id,
      account_id: cash,
      balance: -1200.5,
      gap: -30.25,
      kind: 'adjustment',
      date: '2026-11-08',
    }),
  ]);
});

it.each([
  ['notADay', {date: '8 Nov' as never}],
  ['notAnAmount', {balance: Number.POSITIVE_INFINITY}],
  ['notAnAmount', {balance: Number.NaN}],
  ['notAnAmount', {gap: 1e14}],
  ['notAKind', {kind: 'income' as never}],
  ['notTheUsersAccount', {accountId: 'nowhere'}],
  ['noteTooLong', {note: 'x'.repeat(201)}],
] as const)('refuses %s, and stores nothing', async (expected, more) => {
  expect(await rule(createCheckpoint(userId, input(more)))).toBe(expected);
  expect(await stored()).toEqual([]);
});

it('an edit is checked as the checkpoint it would leave, and refused whole', async () => {
  const id = await createCheckpoint(userId, input());
  expect(await rule(updateCheckpoint(id, {kind: 'gain' as never, note: 'never stored'}))).toBe('notAKind');
  expect(await stored()).toEqual([expect.objectContaining({kind: 'adjustment', note: 'statement'})]);
  await updateCheckpoint(id, {kind: 'revaluation'});
  expect(await stored()).toEqual([expect.objectContaining({kind: 'revaluation'})]);
});

it('deletes', async () => {
  const id = await createCheckpoint(userId, input());
  await deleteCheckpoint(id);
  expect(await stored()).toEqual([]);
});

it('reads a stored kind it does not know as an adjustment, the neutral reading', () => {
  expect(toCheckpointKind('revaluation')).toBe('revaluation');
  expect(toCheckpointKind('adjustment')).toBe('adjustment');
  expect(toCheckpointKind('')).toBe('adjustment');
  expect(toCheckpointKind('gain')).toBe('adjustment');
});

it('cannot be recorded without a user', async () => {
  await expect(createCheckpoint('', input())).rejects.toThrow('user id is empty');
});

/**
 * Check balance says what it records (audit 2026-11-29 M3, thesis Rule 3, S1):
 * the gap shown, the gap stored and the gap the account screen lists for the
 * count after saving are one number, the count's own gap as the record holds it.
 * Figures are worked by hand.
 */
describe('what a count records', () => {
  let snacks = '';
  const nov = (d: number): IsoDay => `2026-11-${String(d).padStart(2, '0')}` as IsoDay; // two digits, a real November day
  const spend = (accountId: string, amount: number, d: number) =>
    services.createExpense(userId, 'Spent', amount, '', snacks, `${nov(d)}T10:00:00`, {accountId});
  const bankWith = (openingBalance: number, openingDate: string | null) =>
    createAccount(userId, {
      name: 'Bank',
      type: 'bank',
      openingBalance,
      openingDate,
      icon: 'landmark',
      color: '#333333',
    });
  const listedGap = async (accountId: string, id: string) =>
    (await getAccountCounts(userId, accountId)).find(count => count.id === id)?.gap;
  const balanceOn = async (accountId: string, d: number) =>
    (await getAccountBalance(userId, accountId, nov(d))).balance;

  beforeEach(async () => {
    snacks = await services.createCategory('Snacks', userId, 'utensils', '#111111', 'expense');
  });

  it('a second count on one day: its gap is from the entries, not from the count it sets aside', async () => {
    const bank = await bankWith(1000, null);
    await spend(bank, 100, 5); // the entries give 900 at the end of the 8th
    const first = await acceptCheckpoint(userId, {accountId: bank, balance: 1100, date: nov(8), note: ''});
    expect(first.gap).toBe(200);
    // Counted again on the 8th: 1,200. The 1,100 is set aside and keeps no gap; this one finds 1,200 − 900.
    expect(await previewCheckpoint(userId, bank, 1200, nov(8))).toEqual({derived: 900, gap: 300});
    const second = await acceptCheckpoint(userId, {accountId: bank, balance: 1200, date: nov(8), note: ''});
    expect(second.gap).toBe(300);
    expect((await database.get<Checkpoint>('checkpoints').find(second.id)).gap).toBe(300);
    expect(await listedGap(bank, second.id)).toBe(300);
    expect(await balanceOn(bank, 8)).toBe(1200);
  });

  it('a count dated before the "as of" day becomes the starting count: no gap of its own', async () => {
    const bank = await bankWith(5000, nov(10)); // 5,000 at the end of the 10th
    await spend(bank, 1000, 3);
    await spend(bank, 1000, 8);
    // Opening 5,000 + 2,000 = 7,000, so the record says 6,000 at the end of the 5th.
    expect(await balanceOn(bank, 5)).toBe(6000);
    expect(await previewCheckpoint(userId, bank, 6500, nov(5))).toEqual({derived: 6000, gap: 0, starting: true});
    const count = await acceptCheckpoint(userId, {accountId: bank, balance: 6500, date: nov(5), note: ''});
    expect(count.gap).toBe(0);
    expect((await database.get<Checkpoint>('checkpoints').find(count.id)).gap).toBe(0);
    expect(await listedGap(bank, count.id)).toBe(0);
    // Opening is now 6,500 + 1,000 = 7,500; the count of the 10th finds 5,000 − (6,500 − 1,000) = −500.
    expect(await balanceOn(bank, 5)).toBe(6500);
    expect(await balanceOn(bank, 10)).toBe(5000);
    expect((await getAccountCounts(userId, bank)).map(c => c.gap)).toEqual([0, -500]);
  });

  it('an ordinary count: the gap against the record, as before', async () => {
    const bank = await bankWith(5000, nov(1));
    await spend(bank, 300, 4);
    expect(await previewCheckpoint(userId, bank, 4600, nov(6))).toEqual({derived: 4700, gap: -100});
    const count = await acceptCheckpoint(userId, {accountId: bank, balance: 4600, date: nov(6), note: ''});
    expect(count.gap).toBe(-100);
    expect(await listedGap(bank, count.id)).toBe(-100);
  });

  // Of two counts on one day the one stated later stands (thesis "Count"). A Check balance is always
  // stated after its account, so on the "as of" day it stands over the form's count.
  it('a Check balance on the "as of" day stands over the form count, and becomes the starting count', async () => {
    const bank = await bankWith(5000, nov(10));
    await spend(bank, 1000, 8);
    expect(await previewCheckpoint(userId, bank, 4800, nov(10))).toEqual({derived: 5000, gap: 0, starting: true});
    await acceptCheckpoint(userId, {accountId: bank, balance: 4800, date: nov(10), note: ''});
    expect(await balanceOn(bank, 10)).toBe(4800);
    expect(await balanceOn(bank, 7)).toBe(5800); // Opening 4,800 + 1,000
    // Changing the form's balance does not move its place (thesis "Statement"): the check still stands.
    await updateAccount(bank, {openingBalance: 5100});
    expect(await balanceOn(bank, 10)).toBe(4800);
  });

  // Owner, 2026-11-29: a Check balance always stands on its day, even over a form count stated
  // later that day (telling the two apart would need a stored "stated at", a schema change he declined).
  it('a Check balance stands on its day over an "as of" count switched on afterwards', async () => {
    const bank = await bankWith(0, null);
    await acceptCheckpoint(userId, {accountId: bank, balance: 4800, date: nov(12), note: ''});
    await updateAccount(bank, {openingBalance: 5000, openingDate: nov(12)});
    expect(await balanceOn(bank, 12)).toBe(4800);
  });

  it('a Check balance stands on its day when the form’s day is moved onto it', async () => {
    const bank = await bankWith(5000, nov(10));
    await acceptCheckpoint(userId, {accountId: bank, balance: 4800, date: nov(12), note: ''});
    await updateAccount(bank, {openingDate: nov(12)});
    expect(await balanceOn(bank, 12)).toBe(4800);
  });

  // Phase 1 A1: a tapped check opens Check balance in edit mode; saving revises that same check
  // (one write), its gap worked out again against the record, and nothing else on it changes.
  it('revising a check moves its count and day, works its gap out again, and keeps its note and account', async () => {
    const bank = await bankWith(5000, nov(1));
    await spend(bank, 300, 4);
    const count = await acceptCheckpoint(userId, {accountId: bank, balance: 4600, date: nov(6), note: 'statement'});
    expect(count.gap).toBe(-100);
    expect(await reviseCheckpoint(userId, count.id, {balance: 4750, date: nov(7)})).toEqual({gap: 50});
    const after = await database.get<Checkpoint>('checkpoints').find(count.id);
    expect([after.balance, after.date, after.gap, after.note, after.accountId]).toEqual([
      4750,
      nov(7),
      50,
      'statement',
      bank,
    ]);
    expect(await listedGap(bank, count.id)).toBe(50);
    expect(await database.get<Checkpoint>('checkpoints').query().fetchCount()).toBe(1);
  });

  it("refuses to revise another user's check", async () => {
    const bank = await bankWith(5000, nov(1));
    const count = await acceptCheckpoint(userId, {accountId: bank, balance: 4600, date: nov(6), note: ''});
    const other = await services.createUser('Ravi', '');
    expect(await rule(reviseCheckpoint(other, count.id, {balance: 1, date: nov(6)}))).toBe('notTheUsersAccount');
  });
});
