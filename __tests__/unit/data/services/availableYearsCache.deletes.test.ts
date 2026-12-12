/**
 * F50 (manual 2026-12, A-015, A-104, I-034): the month picker kept a year
 * after its last expense was deleted, across restarts. The cache only ever
 * added years (an expense saved) or was rebuilt after a restore; a delete,
 * or a date moved to another year, left the old year in it for good.
 *
 * Real LokiJS database. The one stand-in is the distinct-years SQL, which
 * LokiJS cannot run (it is run on SQLite in __tests__/sqlite): here it reads
 * the same rows through the query builder.
 */
import {waitFor} from '@testing-library/react-native';
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../src/data/database/database';
import * as expenseService from '../../../../src/data/services/expenseService';
import {
  ensureYearInCache,
  getCachedYears,
  loadAvailableYears,
  subscribeToYears,
} from '../../../../src/data/services/availableYearsCache';
import {seedAccounts} from '../../../harness/accountsSeed';
import * as services from '../../../harness/services';

const yearsInDatabase = async (userId: string): Promise<number[]> => {
  const rows = await database.get('expenses').query(Q.where('user_id', userId)).unsafeFetchRaw();
  const years = rows.map(row => Number(String((row as {date?: unknown}).date).slice(0, 4))); // a raw expense row has its date
  return [...new Set(years)].sort((a, b) => a - b);
};

beforeEach(() => {
  jest.spyOn(expenseService, 'getAvailableExpenseYears').mockImplementation(yearsInDatabase);
});
afterEach(() => jest.restoreAllMocks());

it('drops a year from the list once its last expense is deleted', async () => {
  const seed = await seedAccounts();
  const thisYear = new Date().getFullYear();
  const heard: number[][] = [];
  const unsubscribe = subscribeToYears((userId, years) => {
    if (userId === seed.userId) {
      heard.push(years);
    }
  });
  try {
    await loadAvailableYears(seed.userId);
    const old = await services.createExpense(seed.userId, 'Old', 10, '', seed.snacks, '2023-03-15T10:00:00');
    ensureYearInCache(seed.userId, 2023);
    expect(getCachedYears(seed.userId)).toEqual([2023, thisYear]);

    await services.deleteExpenseById(old);
    await waitFor(() => expect(getCachedYears(seed.userId)).toEqual([thisYear]));
    expect(heard.at(-1)).toEqual([thisYear]);
  } finally {
    unsubscribe();
  }
});

it('drops a year once its last expense is moved to another year', async () => {
  const seed = await seedAccounts();
  const thisYear = new Date().getFullYear();
  const unsubscribe = subscribeToYears(() => undefined);
  try {
    await loadAvailableYears(seed.userId);
    const old = await services.createExpense(seed.userId, 'Old', 10, '', seed.snacks, '2023-03-15T10:00:00');
    ensureYearInCache(seed.userId, 2023);
    await services.updateExpenseById(old, undefined, undefined, undefined, undefined, `${thisYear}-01-02T10:00:00`);
    await waitFor(() => expect(getCachedYears(seed.userId)).toEqual([thisYear]));
  } finally {
    unsubscribe();
  }
});
