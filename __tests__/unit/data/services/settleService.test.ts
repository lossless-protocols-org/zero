/**
 * Settle up with a person (board a-settle; design §19 G3): paid back is a
 * move through the chosen account; let go is forgiven, one debt row through
 * the default account and one expense or money in on it, so the person
 * moves by the amount, Spent or Money in carries it, and net worth changes
 * by exactly that and nothing else (thesis section 10, "forgive 2,000").
 * Real LokiJS database.
 */
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../src/data/database/database';
import type {Debt} from '../../../../src/data/database/models/Debt';
import {defaultAccountId} from '../../../../src/data/database/defaultAccount';
import {defaultIncomeCategoryId} from '../../../../src/data/database/defaultIncomeCategory';
import {createAccount} from '../../../../src/data/services/accountService';
import {settlePerson, SettleRuleError, type SettleInput} from '../../../../src/data/services/settleService';
import {getAccountBalance, getNetWorth, getPersonBalances} from '../../../../src/data/services/netWorthService';
import {getDayRangeSummary} from '../../../../src/data/services/periodSummaryService';
import * as services from '../../../harness/services';

const DAY = '2026-11-21';
const WHEN = `${DAY}T10:00:00`;
const units = (amount: number) => Math.round(amount * 10_000);

let userId = '';
let food = '';
let friend = '';
let bank = '';

const balanceOf = async (debtorId: string) =>
  (await getPersonBalances(userId, DAY)).find(person => person.debtorId === debtorId)?.balance ?? NaN;
const worth = async () => units((await getNetWorth(userId, DAY)).total);
const summary = () => getDayRangeSummary(userId, '2026-11-20', DAY);
const settle = (input: Partial<SettleInput>) =>
  settlePerson(userId, {
    debtorId: friend,
    amount: 2000,
    date: WHEN,
    way: 'paidBack',
    description: 'Settled up',
    title: 'Mira',
    ...input,
  });

beforeEach(async () => {
  await services.deleteAllData();
  userId = await services.createUser('Asha', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  food = await services.createCategory('Gifts', userId, 'gift', '#111111', 'expense');
  friend = await services.createDebtor('Mira', userId, 'user', 'Friends', '#222222');
  bank = await createAccount(userId, {
    name: 'SBI',
    type: 'bank',
    openingBalance: 10_000,
    openingDate: null,
    icon: '',
    color: '',
  });
});

describe('they owe you 5,000', () => {
  beforeEach(async () => {
    await services.createDebt(userId, 5000, 'Lent', friend, '2026-11-10T10:00:00', 'Lend', {accountId: bank});
  });

  it('paid back through an account is a move: net worth, Spent and Money in do not change', async () => {
    const before = await worth();
    await settle({way: 'paidBack', amount: 5000, accountId: bank});
    expect(await balanceOf(friend)).toBe(0);
    expect((await getAccountBalance(userId, bank, DAY)).balance).toBe(10_000);
    expect(await worth()).toBe(before);
    const sums = await summary();
    expect([sums.spent, sums.received]).toEqual([0, 0]);
  });

  it('let go of 2,000: they owe 3,000, Spent rises by 2,000, net worth falls by exactly 2,000', async () => {
    const before = await worth();
    const defaultBefore = (await getAccountBalance(userId, defaultAccountId(userId), DAY)).balance;
    await settle({way: 'letGo', amount: 2000, categoryId: food});
    expect(await balanceOf(friend)).toBe(3000);
    expect((await summary()).spent).toBe(2000);
    expect((await summary()).received).toBe(0);
    expect(await worth()).toBe(before - units(2000));
    // The default account nets to nothing; the bank is untouched.
    expect((await getAccountBalance(userId, defaultAccountId(userId), DAY)).balance).toBe(defaultBefore);
    expect((await getAccountBalance(userId, bank, DAY)).balance).toBe(5000);
    // The debt row names the default account: it is never a row with no account.
    const rows = await database.get<Debt>('debts').query(Q.where('debtor_id', friend)).fetch();
    expect(rows.every(row => !!row.accountId)).toBe(true);
  });

  it('let go of all of it: the person reaches zero', async () => {
    await settle({way: 'letGo', amount: 5000, categoryId: food});
    expect(await balanceOf(friend)).toBe(0);
  });

  it('refuses an income category, more than stands, and nothing at all, and writes nothing', async () => {
    const count = () => database.get('debts').query().fetchCount();
    const rows = await count();
    await expect(settle({way: 'letGo', categoryId: defaultIncomeCategoryId(userId)})).rejects.toBeInstanceOf(
      SettleRuleError,
    );
    await expect(settle({amount: 5000.01})).rejects.toMatchObject({rule: 'moreThanStands'});
    await expect(settle({amount: 0})).rejects.toMatchObject({rule: 'amountNotPositive'});
    await expect(settle({accountId: 'nowhere'})).rejects.toMatchObject({rule: 'notAnAccount'});
    expect(await count()).toBe(rows);
    expect((await summary()).spent).toBe(0);
  });
});

describe('you owe them 4,000', () => {
  beforeEach(async () => {
    await services.createDebt(userId, 4000, 'Borrowed', friend, '2026-11-10T10:00:00', 'Borrow', {accountId: bank});
  });

  it('they let it go: you owe nothing, Money in rises by 4,000, net worth rises by exactly 4,000', async () => {
    const before = await worth();
    await settle({way: 'letGo', amount: 4000, categoryId: defaultIncomeCategoryId(userId)});
    expect(await balanceOf(friend)).toBe(0);
    const sums = await summary();
    expect([sums.received, sums.spent]).toEqual([4000, 0]);
    expect(await worth()).toBe(before + units(4000));
  });

  it('I paid them, naming no account: the default account takes it (§19 G2), and net worth does not move', async () => {
    const before = await worth();
    await settle({way: 'paidBack', amount: 4000, accountId: null});
    expect(await balanceOf(friend)).toBe(0);
    expect(await worth()).toBe(before);
  });
});

it('refuses to settle with a person when nothing stands between you', async () => {
  await expect(settle({})).rejects.toMatchObject({rule: 'nothingToSettle'});
});

/**
 * Audit 2026-12-24 (B176, case PER-111): the person screen and the settle form count what stands
 * to the end of today; settling must count the same rows. A row dated after today (the clock set
 * back, or a debt dated ahead) made the two differ: the form offered an amount the write refused,
 * or the write took the other side's direction.
 */
describe('rows dated after today', () => {
  const TODAY = DAY as Parameters<typeof settlePerson>[2]; // the suite's day, written as YYYY-MM-DD
  const later = '2026-11-25T10:00:00';

  it('settles all that stands today, though a later row lowers the sum of every row', async () => {
    await services.createDebt(userId, 2000, 'Lunch', friend, WHEN, 'Lend');
    await services.createDebt(userId, 1500, 'Dated ahead', friend, later, 'Borrow');
    expect(await balanceOf(friend)).toBe(2000);
    await settlePerson(
      userId,
      {debtorId: friend, amount: 2000, date: WHEN, way: 'paidBack', description: 'Settled up', title: 'Mira'},
      TODAY,
    );
    expect(await balanceOf(friend)).toBe(0);
  });

  it('takes the direction of what stands today, not of every row', async () => {
    await services.createDebt(userId, 2000, 'Lunch', friend, WHEN, 'Lend');
    await services.createDebt(userId, 2500, 'Dated ahead', friend, later, 'Borrow');
    await settlePerson(
      userId,
      {debtorId: friend, amount: 300, date: WHEN, way: 'paidBack', description: 'Settled up', title: 'Mira'},
      TODAY,
    );
    // They owed 2,000 today and paid 300 back: 1,700, not 2,300.
    expect(await balanceOf(friend)).toBe(1700);
  });

  it('refuses when nothing stands today, though a later row exists', async () => {
    await services.createDebt(userId, 2000, 'Dated ahead', friend, later, 'Lend');
    await expect(
      settlePerson(
        userId,
        {debtorId: friend, amount: 2000, date: WHEN, way: 'paidBack', description: 'Settled up', title: 'Mira'},
        TODAY,
      ),
    ).rejects.toMatchObject({rule: 'nothingToSettle'});
  });
});
