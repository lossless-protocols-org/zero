/**
 * "Same as last month? Copy" on Home (moved from the Money tab in round
 * three). Offered only while the shown month has no money in and the month
 * before had some; the copy lands on the shown month and the offer goes.
 * Real store and LokiJS database; focus is a mount/unmount stand-in.
 */
import {act, waitFor} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchIncomesByMonth} from '../../../../../src/store/slices/incomeDataSlice';
import {createIncome, getIncomesByMonth} from '../../../../../src/data/services/incomeService';
import {createRule, materialiseDue, setRulePaused} from '../../../../../src/data/services/recurringService';
import {defaultAccountId} from '../../../../../src/data/database/defaultAccount';
import {periodFor} from '../../../../../src/domain/period';
import type {IsoDay} from '../../../../../src/domain/types';
import {useCopyLastMonthIncome} from '../../../../../src/features/spending/hooks/useCopyLastMonthIncome';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

const NOW = new Date(2026, 10, 15, 12, 0, 0);
let userId = '';

beforeAll(() => jest.useFakeTimers({now: NOW, advanceTimers: true}));
afterAll(() => jest.useRealTimers());
beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await store.dispatch(fetchUserData());
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async (yearMonth: string) => {
  await act(async () => {
    await store.dispatch(fetchIncomesByMonth(yearMonth));
  });
  const view = await renderHookInApp(() => useCopyLastMonthIncome(yearMonth));
  await settle();
  return view;
};

it('offers last month when this month has no money in and last month had some, and copies it', async () => {
  await createIncome(userId, {categoryId: `inc_${userId}`, amount: 50_000, date: '2026-10-01', note: 'Pay'});
  const view = await show('2026-11');
  expect(view.result.current.from?.start).toBe(periodFor('2026-10').start);
  let ok = false;
  await act(async () => {
    ok = await view.result.current.copy();
  });
  expect(ok).toBe(true);
  const copied = await getIncomesByMonth(userId, periodFor('2026-11'));
  expect(copied.map(row => [row.amount, row.note])).toEqual([[50_000, 'Pay']]);
  // Once this month has money in, nothing is offered.
  await act(async () => {
    await store.dispatch(fetchIncomesByMonth('2026-11'));
  });
  await waitFor(() => expect(view.result.current.from).toBeNull());
  await view.unmount();
});

it('offers nothing when last month had no money in', async () => {
  const view = await show('2026-11');
  expect(view.result.current.from).toBeNull();
  await view.unmount();
});

it('offers nothing when this month already has money in', async () => {
  await createIncome(userId, {categoryId: `inc_${userId}`, amount: 1_000, date: '2026-10-01', note: ''});
  await createIncome(userId, {categoryId: `inc_${userId}`, amount: 2_000, date: '2026-11-02', note: ''});
  const view = await show('2026-11');
  expect(view.result.current.from).toBeNull();
  await view.unmount();
});

/**
 * Audit 7a (2026-11-29): with Pro, a salary a live recurring rule makes is
 * the rule's to make. Copied as a plain entry, the rule then posts it again
 * on its day. Without Pro rules post nothing, so it is copied like any row.
 */
describe('money in a recurring rule made', () => {
  afterEach(async () => {
    await act(async () => resetEntitlement());
  });
  const salaryRule = async (): Promise<string> => {
    const id = await createRule(
      userId,
      {
        target: 'income',
        title: 'Salary',
        categoryId: `inc_${userId}`,
        accountId: defaultAccountId(userId),
        toAccountId: null,
        amount: 80_000,
        cadence: 'monthly',
        interval: 1,
        startDate: '2026-10-25',
        endDate: null,
        remindDaysBefore: null,
      },
      '2026-10-25' as IsoDay, // a day in YYYY-MM-DD
    );
    await materialiseDue(userId, '2026-10-25' as IsoDay); // the October salary, made by the rule
    return id;
  };
  const novemberAfterCopy = async () => {
    const view = await show('2026-11');
    expect(view.result.current.from?.start).toBe(periodFor('2026-10').start);
    await act(async () => {
      await view.result.current.copy();
    });
    await view.unmount();
  };
  const november = async () =>
    (await getIncomesByMonth(userId, periodFor('2026-11'))).map(row => [row.note, row.amount]).sort();

  it('with Pro is not copied: the rule makes this month’s on its day, once', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    await salaryRule();
    await createIncome(userId, {categoryId: `inc_${userId}`, amount: 2_000, date: '2026-10-05', note: 'Gift'});
    await novemberAfterCopy();
    await materialiseDue(userId, '2026-11-25' as IsoDay); // the rule's November salary, as the producer makes it with Pro
    expect(await november()).toEqual([
      ['Gift', 2_000],
      ['Salary', 80_000],
    ]);
  });

  it('with Pro, alone, is not offered: there is nothing to copy', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    await salaryRule();
    const view = await show('2026-11');
    expect(view.result.current.from).toBeNull();
    await view.unmount();
  });

  it('without Pro rules post nothing, so it is offered and copied', async () => {
    await salaryRule();
    await novemberAfterCopy();
    expect(await november()).toEqual([['Salary', 80_000]]);
  });

  it('with Pro, a paused rule posts nothing, so its salary is copied', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    await setRulePaused(await salaryRule(), true);
    await novemberAfterCopy();
    expect(await november()).toEqual([['Salary', 80_000]]);
  });
});
