/**
 * Renaming a heading on Debts (board a-headings; design R20, §19 G6): every
 * account under it takes the word as its kind and every person as their
 * type, in one batch; no balance and no total moves (thesis Result 3).
 * Real LokiJS database.
 */
import {AccountRuleError, createAccount, getAccountById} from '../../../../src/data/services/accountService';
import {renameHeading} from '../../../../src/data/services/headingService';
import {getNetWorth} from '../../../../src/data/services/netWorthService';
import * as services from '../../../harness/services';

const DAY = '2026-11-21';
let userId = '';

const card = (name: string, kind = '') =>
  createAccount(userId, {name, type: 'card', kind, openingBalance: -1000, openingDate: null, icon: '', color: ''});

beforeEach(async () => {
  await services.deleteAllData();
  userId = await services.createUser('Asha', '');
});

it('renames the accounts and the people under a heading, and no figure moves', async () => {
  const a = await card('Harbor Rewards');
  const b = await card('Harbor Platinum', 'Cards');
  const other = await card('Axis', 'Other cards');
  const yuva = await services.createDebtor('Yuva', userId, 'user', 'Friends', '#222222');
  const baba = await services.createDebtor('Baba', userId, 'user', 'Family', '#222222');
  await services.createDebt(userId, 500, 'Lunch', yuva, '2026-11-04T10:00:00', 'Lend');
  const before = await getNetWorth(userId, DAY);

  await renameHeading(userId, {accountIds: [a, b], debtorIds: [yuva]}, '  Credit  cards ');

  expect((await getAccountById(a))?.kind).toBe('Credit cards');
  expect((await getAccountById(b))?.kind).toBe('Credit cards');
  expect((await getAccountById(other))?.kind).toBe('Other cards');
  expect((await services.getDebtorByDebtorId(yuva))?.type).toBe('Credit cards');
  expect((await services.getDebtorByDebtorId(baba))?.type).toBe('Family');
  const after = await getNetWorth(userId, DAY);
  expect(after.total).toBe(before.total);
  expect(after.lines).toEqual(before.lines);
});

it('refuses an empty or over-long word and changes nothing', async () => {
  const a = await card('Harbor Rewards', 'Cards');
  await expect(renameHeading(userId, {accountIds: [a], debtorIds: []}, '   ')).rejects.toBeInstanceOf(AccountRuleError);
  await expect(renameHeading(userId, {accountIds: [a], debtorIds: []}, 'x'.repeat(21))).rejects.toMatchObject({
    rule: 'kindTooLong',
  });
  expect((await getAccountById(a))?.kind).toBe('Cards');
});

it('passes over ids that are not the user’s', async () => {
  const other = await services.createUser('Ravi', '');
  const theirs = await services.createDebtor('Sam', other, 'user', 'Friends', '#222222');
  await renameHeading(userId, {accountIds: [], debtorIds: [theirs]}, 'Mine');
  expect((await services.getDebtorByDebtorId(theirs))?.type).toBe('Friends');
});
