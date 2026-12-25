/**
 * Audit 2026-12-24 (B140, case CHAIN-033): a write that is not a rule action
 * can change what should be reminded: archiving the category a rule files
 * under stops the rule, deleting the entry a Paid made reopens the bill. The
 * producers follow such a write themselves, with Pro only, and a pass's own
 * writes do not start another pass. Real LokiJS database; the native reminders
 * module is a stand-in.
 */
import {database} from '../../../src/data/database/database';
import {softDeleteCategoryById} from '../../../src/data/services/categoryService';
import {createRule} from '../../../src/data/services/recurringService';
import {rerunProducers, startRecurringProducers} from '../../../src/pro/producers';
import {fireAtOf} from '../../../src/pro/reminders';
import {shiftIsoDay, todayIsoDay} from '../../../src/domain/dates';
import {seedAccounts, type AccountsSeed} from '../../harness/accountsSeed';
import {resetEntitlement, setEntitlement} from '../../harness/mocks/entitlement';

const mockReplaceAll = jest.fn<Promise<void>, [string]>(async () => undefined);
jest.mock('../../../src/native/specs/NativeReminders', () => ({
  __esModule: true,
  default: {replaceAll: (json: string) => mockReplaceAll(json), permission: jest.fn(), requestPermission: jest.fn()},
}));
jest.mock('../../../src/pro/entitlementStore', () => require('../../harness/mocks/entitlement').entitlementStoreMock());

const settle = () => new Promise<void>(resolve => setTimeout(resolve, 50));
const lastPlanned = () => JSON.parse(mockReplaceAll.mock.calls.at(-1)?.[0] ?? '[]') as Array<{title: string}>;

let seed: AccountsSeed;
const rent = (startDate: string) =>
  createRule(
    seed.userId,
    {
      target: 'expense',
      title: 'Rent',
      categoryId: seed.snacks,
      accountId: seed.bank,
      toAccountId: null,
      amount: 100,
      cadence: 'everyNDays',
      interval: 1,
      startDate,
      endDate: null,
      remindDaysBefore: 0,
    },
    todayIsoDay(),
  );

beforeAll(() => startRecurringProducers(({title}) => ({title, body: 'Due'})));
beforeEach(async () => {
  seed = await seedAccounts();
});
afterEach(async () => {
  await settle();
  resetEntitlement();
});

it('with Pro: archiving the category a rule files under takes its reminders away at once', async () => {
  setEntitlement({state: 'subscribed'});
  await rent(shiftIsoDay(todayIsoDay(), 1));
  await rerunProducers();
  await settle();
  expect(lastPlanned().length).toBeGreaterThan(0);
  mockReplaceAll.mockClear();

  await softDeleteCategoryById(seed.snacks);
  await settle();

  expect(mockReplaceAll).toHaveBeenCalled();
  expect(lastPlanned()).toEqual([]);
});

it("a pass's own writes do not start another pass", async () => {
  await rent(todayIsoDay()); // due today; written without Pro, so no pass has run yet
  await settle();
  setEntitlement({state: 'subscribed'});
  mockReplaceAll.mockClear();
  await rerunProducers(); // makes the entry and moves the rule on: two watched writes of its own
  await settle();
  expect(await database.get('expenses').query().fetchCount()).toBe(1);
  expect(mockReplaceAll).toHaveBeenCalledTimes(1);
});

it('without Pro: a write starts no pass', async () => {
  await rent(shiftIsoDay(todayIsoDay(), 1));
  await settle();
  mockReplaceAll.mockClear();
  await softDeleteCategoryById(seed.snacks);
  await settle();
  expect(mockReplaceAll).not.toHaveBeenCalled();
});

/**
 * B171 (case NOTIF-121): a bill further off than the planning window (a yearly one, 99 days away)
 * had no reminder unless zero was opened in the two months before it.
 */
it('plans the reminder of a rule whose next occurrence is past the window', async () => {
  const day = shiftIsoDay(todayIsoDay(), 99);
  await createRule(
    seed.userId,
    {
      target: 'expense',
      title: 'Insurance',
      categoryId: seed.snacks,
      accountId: seed.bank,
      toAccountId: null,
      amount: 9000,
      cadence: 'yearly',
      interval: 1,
      startDate: day,
      endDate: null,
      remindDaysBefore: 7,
    },
    todayIsoDay(),
  );
  setEntitlement({state: 'subscribed'});
  await rerunProducers();
  const planned = JSON.parse(mockReplaceAll.mock.calls.at(-1)?.[0] ?? '[]') as Array<{title: string; fireAtMs: number}>;
  expect(planned.map(reminder => reminder.title)).toEqual(['Insurance']);
  expect(planned[0]?.fireAtMs).toBe(fireAtOf(day, 7));
});
