/**
 * M22 (v2.7.1): expense reads, tested on a real (LokiJS) database instead of
 * the service's source text.
 */
import {defaultAccountId} from '../../../../src/data/database/defaultAccount';
import {database} from '../../../../src/data/database/database';
import * as services from '../../../harness/services';
import {Q, Query} from '@nozbe/watermelondb';
import {periodFor} from '../../../../src/domain/period';
import {createRule, getRuleById, payOccurrence} from '../../../../src/data/services/recurringService';
import {seedAccounts} from '../../../harness/accountsSeed';
import {shiftIsoDay, todayIsoDay} from '../../../../src/domain/dates';
import {deleteExpenseById} from '../../../../src/data/services/expenseService';

beforeEach(async () => {
  await database.write(async () => {
    await database.unsafeResetDatabase();
  });
});

it('still names the category of an expense whose category was soft-deleted', async () => {
  const categoryId = await services.createCategory('Fuel', 'u1', 'car', '#123456', 'expense');
  await services.createExpense('u1', 'Petrol', 900, '', categoryId, '2026-10-05T10:00:00');
  await services.softDeleteCategoryById(categoryId);
  const [expense] = await services.getAllExpensesByMonth('u1', periodFor('2026-10'));
  expect(expense?.category?.name).toBe('Fuel');
});

it('returns an expense whose category row is gone, with no category, rather than failing', async () => {
  // The services no longer write such a row; an old database or a sync can still hold one.
  const categoryId = await services.createCategory('Gone', 'u1', null, null, 'expense');
  await services.createExpense('u1', 'Orphan', 5, '', categoryId, '2026-10-05T10:00:00');
  await database.write(async () => {
    await (await database.get('categories').find(categoryId)).destroyPermanently();
  });
  const [expense] = await services.getAllExpensesByMonth('u1', periodFor('2026-10'));
  expect(expense?.title).toBe('Orphan');
  expect(expense?.category).toBeUndefined();
});

it('reads a day and a category-month through the same mapping', async () => {
  const categoryId = await services.createCategory('Food', 'u1', 'pizza', '#654321', 'expense');
  await services.createExpense('u1', 'Lunch', 12, '', categoryId, '2026-10-05T12:00:00');
  await services.createExpense('u1', 'Dinner', 20, '', categoryId, '2026-10-06T20:00:00');
  expect((await services.getAllExpensesByDate('u1', '2026-10-05')).map(e => e.title)).toEqual(['Lunch']);
  expect(
    (await services.getAllExpensesByCategoryAndMonth('u1', categoryId, periodFor('2026-10'))).map(e => e.title).sort(),
  ).toEqual(['Dinner', 'Lunch']);
});

it('month, day and category reads return plain rows with exactly the ExpenseWithCategory fields', async () => {
  const categoryId = await services.createCategory('Food', 'u1', 'pizza', '#654321', 'expense');
  await services.createExpense('u1', 'Lunch', 12.5, '', categoryId, '2026-10-05T12:00:00');
  const expected = {
    title: 'Lunch',
    amount: 12.5,
    description: '',
    categoryId,
    userId: 'u1',
    date: '2026-10-05T12:00:00',
    category: {id: categoryId, name: 'Food', icon: 'pizza', color: '#654321'},
    // 3.0 (P9): entered by hand, so no rule.
    recurringId: null,
    // Paid from the default account (schema v5), for the row's "Category · Account" line.
    accountId: defaultAccountId('u1'),
  };
  for (const rows of [
    await services.getAllExpensesByMonth('u1', periodFor('2026-10')),
    await services.getAllExpensesByDate('u1', '2026-10-05'),
    await services.getAllExpensesByCategoryAndMonth('u1', categoryId, periodFor('2026-10')),
  ]) {
    const [row] = rows;
    // No WatermelonDB internals (_status, _changed) and no model instance reach Redux.
    expect(Object.keys(row ?? {}).sort()).toEqual(['id', ...Object.keys(expected)].sort());
    expect(row).toMatchObject(expected);
  }
});

it('reads the month without hydrating a Model per expense (the 2.7.1 gate: ≤ 15 ms at 10k on the Moto)', async () => {
  const categoryId = await services.createCategory('Coffee', 'u1', null, null, 'expense');
  await services.createExpense('u1', 'Coffee', 3, '', categoryId, '2026-10-05T09:00:00');
  const fetch = jest.spyOn(Query.prototype, 'fetch');
  await services.getAllExpensesByMonth('u1', periodFor('2026-10'));
  await services.getAllExpensesByDate('u1', '2026-10-05');
  await services.getAllExpensesByCategoryAndMonth('u1', categoryId, periodFor('2026-10'));
  const hydratedTables = fetch.mock.contexts.map(query => (query as {collection: {table: string}}).collection.table); // `this` of Query#fetch
  expect(hydratedTables).not.toContain('expenses');
  fetch.mockRestore();
});

/**
 * Audit 2026-11-29 §7a (V2 §19 G13): the form never offers a day after today
 * (DatePicker maxDate = now, a day picker: any time today is fine), but the
 * service took a future or malformed date from any caller. The same rule now
 * holds in the service. Today's day is worked out here by hand, not with the
 * service's own helper.
 */
describe('createExpense refuses a date the form would not give', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const localDay = (shiftDays: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + shiftDays);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const make = async (date: string) => {
    const categoryId = await services.createCategory('Food', 'u1', 'pizza', '#654321', 'expense');
    return services.createExpense('u1', 'Lunch', 12, '', categoryId, date);
  };

  it.each([
    ['tomorrow', () => `${localDay(1)}T00:00:01`],
    ['next year', () => `${localDay(366)}T09:00:00`],
  ])('refuses a day after today (%s), and stores nothing', async (_name, date) => {
    await expect(make(date())).rejects.toMatchObject({rule: 'dateInFuture'});
    expect(await database.get('expenses').query().fetchCount()).toBe(0);
  });

  it.each([
    ['not a date', 'soon'],
    ['empty', ''],
    ['day 30 of February', '2026-02-30T10:00:00'],
    ['hour 24', '2026-10-05T24:00:00'],
    ['a UTC instant', '2026-10-05T10:00:00.000Z'],
  ])('refuses a malformed date (%s)', async (_name, date) => {
    await expect(make(date)).rejects.toMatchObject({rule: 'dateMalformed'});
    expect(await database.get('expenses').query().fetchCount()).toBe(0);
  });

  it('takes any time today, as the form does, and a past day', async () => {
    await make(`${localDay(0)}T23:59:59`);
    await services.createExpense(
      'u1',
      'Old',
      5,
      '',
      (await services.getAllCategoriesByUserId('u1', 'expense'))[0]?.id ?? '',
      '2020-02-29T08:00:00',
    );
    expect(await database.get('expenses').query().fetchCount()).toBe(2);
  });
});

/** Ruling A11 (F138): deleting the entry a Paid made puts the occurrence back on its rule. */
it('deleting the expense a Paid made puts the rule back on that occurrence; one made on its day stays deleted', async () => {
  const seed = await seedAccounts();
  const today = todayIsoDay();
  const fields = {
    target: 'expense' as const,
    title: 'Plan',
    categoryId: seed.snacks,
    accountId: seed.bank,
    toAccountId: null,
    amount: 100,
    cadence: 'yearly' as const,
    interval: 1,
    endDate: null,
    remindDaysBefore: null,
  };
  const ahead = await createRule(seed.userId, {...fields, startDate: shiftIsoDay(today, 20)}, today);
  const paid = await payOccurrence(ahead, 0, today, '10:00:00');
  await deleteExpenseById(paid.entryId);
  expect(await getRuleById(ahead)).toMatchObject({nextIndex: 0, nextRun: shiftIsoDay(today, 20)});

  const made = await createRule(seed.userId, {...fields, title: 'Made', startDate: today}, today, {
    makeDueThrough: today,
  });
  const [row] = await database.get('expenses').query(Q.where('recurring_id', made)).fetch();
  await deleteExpenseById(row?.id ?? '');
  expect(await getRuleById(made)).toMatchObject({nextIndex: 1});
});
