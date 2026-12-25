/**
 * W7 fault 2: the restore screen says how many rows the restored rules made. The count is taken
 * from the producers, and `reconcile` folds a call made during a pass into one more pass: a pass
 * that makes nothing (the rows already exist) must not hide what the pass before it made.
 * Real LokiJS database; the native reminders module is a stand-in.
 */
import {createRule} from '../../../src/data/services/recurringService';
import {reconcile} from '../../../src/pro/reconcile';
import {rerunProducers, startRecurringProducers, takeRowsMadeByRules} from '../../../src/pro/producers';
import {todayIsoDay} from '../../../src/domain/dates';
import type {Entitlement} from '../../../src/pro/schema';
import {seedAccounts} from '../../harness/accountsSeed';
import {setEntitlement} from '../../harness/mocks/entitlement';

jest.mock('../../../src/native/specs/NativeReminders', () => ({
  __esModule: true,
  default: {replaceAll: jest.fn(async () => undefined), permission: jest.fn(), requestPermission: jest.fn()},
}));
jest.mock('../../../src/pro/entitlementStore', () => require('../../harness/mocks/entitlement').entitlementStoreMock());

const subscribed = (): Entitlement =>
  // Only the state is read by these producers; the rest is the store's shape.
  ({state: 'subscribed', expiresAtMs: null, endedAtMs: null}) as unknown as Entitlement;

beforeAll(() => startRecurringProducers(({title}) => ({title, body: 'Due'})));

it('a pass folded in that makes nothing keeps the count of the pass before it, and taking it resets it', async () => {
  const seed = await seedAccounts();
  await createRule(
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
      startDate: todayIsoDay(),
      endDate: null,
      remindDaysBefore: null,
    },
    todayIsoDay(),
  );
  takeRowsMadeByRules(seed.userId);
  setEntitlement({state: 'subscribed'});
  // The second call arrives while the first pass runs: it is folded into one more pass, which finds the row made.
  await Promise.all([reconcile(subscribed()), rerunProducers()]);
  expect(takeRowsMadeByRules(seed.userId)).toBe(1);
  expect(takeRowsMadeByRules(seed.userId)).toBe(0);
});

/**
 * A-05 (W8 Android, 2 of 3 year restores): the line was missing although the rules made 19 rows.
 * A pass already running when the import committed made them, and the restore then reset the
 * count "for the data it replaced" before running its own pass, which found nothing left to make.
 * The count is now kept per user: the restore asks for its own new user's, whenever the rows came.
 */
it('tells the rows made for a user, even by a pass that ended before the restore asked, and no one else', async () => {
  const seed = await seedAccounts();
  await createRule(
    seed.userId,
    {
      target: 'expense',
      title: 'Phone',
      categoryId: seed.snacks,
      accountId: seed.bank,
      toAccountId: null,
      amount: 30,
      cadence: 'everyNDays',
      interval: 1,
      startDate: todayIsoDay(),
      endDate: null,
      remindDaysBefore: null,
    },
    todayIsoDay(),
  );
  setEntitlement({state: 'subscribed'});
  // The early pass: it ends before anyone asks.
  await reconcile(subscribed());
  expect(takeRowsMadeByRules('the-replaced-user')).toBe(0);
  await reconcile(subscribed());
  expect(takeRowsMadeByRules(seed.userId)).toBe(1);
});
