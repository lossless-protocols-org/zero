/**
 * The daily-allowance hint under the amount on Add.
 *
 * A failed read shows nothing, never a confident wrong number (audit
 * 2026-11-08 §3.12): the hint used to say the whole daily budget was "left
 * today" when the month's spending could not be read.
 *
 * F1 (design audit 2026-12): the hint is Home's "Today ₹X left" once the entry
 * is saved (budgetMath.budgetStatus, bills still due included), and it shows
 * only for an entry dated today: Home said ₹761 while Add said ₹1,429, and a
 * past date still read "left today".
 */
import {renderHook} from '@testing-library/react-native';
import {useDailyAllowanceHint} from '../../../../../src/features/spending/hooks/useDailyAllowanceHint';
import {budgetStatus} from '../../../../../src/domain/budgetMath';

const mockRead: {fail: boolean} = {fail: false};
const mockBudget = {amount: 3000};
jest.mock('../../../../../src/store/hooks', () => ({
  useAppDispatch: () => jest.fn(),
  useAppSelector: (select: (s: unknown) => unknown) => select(undefined),
}));
jest.mock('../../../../../src/store/slices/userIdSlice', () => ({selectUserId: () => 'u1'}));
jest.mock('../../../../../src/store/slices/budgetDataSlice', () => ({
  fetchBudgetsByMonth: jest.fn(),
  selectCurrentBudget: () => ({amount: mockBudget.amount}),
}));
const mockSpend: {spentOnDay: number; spentBeforeDay: number} = {spentOnDay: 40, spentBeforeDay: 0};
jest.mock('../../../../../src/data/services/periodSummaryService', () => ({
  getAllowanceSpend: () =>
    mockRead.fail ? Promise.reject(new Error('database is locked')) : Promise.resolve({...mockSpend}),
}));
// What recurring expenses are still due (Pro): the database edge, as Home reads it.
const mockDue: {amount: number}[] = [];
jest.mock('../../../../../src/data/services/recurringService', () => ({
  getDueThrough: () =>
    Promise.resolve(
      mockDue.map(({amount}, index) => ({
        ruleId: `r${index}`,
        index: 0,
        day: '2026-12-20',
        title: 'Rent',
        target: 'expense',
        amount,
        leaves: true,
      })),
    ),
}));
jest.mock('../../../../../src/ui/hooks/useProFeature', () => ({useProFeature: () => true}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/errorLog', () => ({appendErrorLog: jest.fn()}));

const hintFor = async (original?: {amount: number; date: string}, createdAt = '2025-11-08T10:00:00', amount = '10') =>
  (await renderHook(() => useDailyAllowanceHint({createdAt, amount, original}))).result.current;

const today = (now: Date) => jest.useFakeTimers({now, advanceTimers: true});
afterEach(() => {
  jest.useRealTimers();
  mockRead.fail = false;
  mockBudget.amount = 3000;
  mockDue.length = 0;
  Object.assign(mockSpend, {spentOnDay: 40, spentBeforeDay: 0});
});

describe('daily-allowance hint', () => {
  it('shows the figure once the month is read', async () => {
    today(new Date(2025, 10, 8, 12));
    const hint = await hintFor();
    expect(hint).not.toBeNull();
    // 3000 over the 23 days from the 8th; 40 already spent that day, 10 typed.
    expect(hint?.dailyBudget).toBeCloseTo(3000 / 23, 6);
    expect(hint?.dailyRemaining).toBeCloseTo(3000 / 23 - 50, 2);
  });

  it('editing a row of the same day does not count its stored amount twice', async () => {
    today(new Date(2025, 10, 8, 12));
    // The day's 40 includes the row being edited (30): other spending that day is 10.
    expect((await hintFor({amount: 30, date: '2025-11-08T09:00:00'}))?.dailyRemaining).toBeCloseTo(3000 / 23 - 20, 2);
  });

  it('a row moved here from another month takes nothing off this month (it was never in it)', async () => {
    today(new Date(2025, 10, 8, 12));
    Object.assign(mockSpend, {spentOnDay: 0, spentBeforeDay: 600});
    const fresh = await hintFor();
    // (3000 − 600) over the 23 days from the 8th, less the 10 typed.
    expect(fresh?.dailyBudget).toBeCloseTo(2400 / 23, 6);
    // The old code took the moved row's 500 off the 600: (3000 − 100) / 23, a wrong, larger allowance.
    expect(await hintFor({amount: 500, date: '2025-10-20T09:00:00'})).toEqual(fresh);
  });

  it("takes the bills still due off, as Home's meter does: ₹761 a day, not ₹1,429", async () => {
    // 4 Dec 2026: 28 days left in December, nothing spent yet, nothing typed.
    today(new Date(2026, 11, 4, 12));
    mockBudget.amount = 40_000;
    mockDue.push({amount: 18_697});
    Object.assign(mockSpend, {spentOnDay: 0, spentBeforeDay: 0});
    const hint = await hintFor(undefined, '2026-12-04T10:00:00', '');
    expect(Math.round(hint?.dailyBudget ?? 0)).toBe(761);
    const home = budgetStatus({
      budget: 40_000,
      spent: 0,
      spentToday: 0,
      dayOfMonth: 4,
      daysInMonth: 31,
      isCurrentMonth: true,
      billsStillDue: 18_697,
    });
    expect(hint?.dailyRemaining).toBe(home.dailyLeft);
  });

  it('shows nothing for an entry dated another day: there is no "today" to speak of', async () => {
    today(new Date(2025, 11, 4, 12));
    expect(await hintFor(undefined, '2025-11-08T10:00:00')).toBeNull();
    expect(await hintFor(undefined, '2025-12-02T10:00:00')).toBeNull();
  });

  it('shows nothing when the month cannot be read', async () => {
    today(new Date(2025, 10, 8, 12));
    mockRead.fail = true;
    expect(await hintFor()).toBeNull();
  });
});

// F84 (manual 2026-12, A-088, XS-021): Got money back from Edit spent saved a refund, and Edit spent came
// back with the day's spend it read when it opened: "₹13,650 over today" where Home said ₹13,600.
it('reads the day again after a refund is saved for the entry', async () => {
  const {act} = require('@testing-library/react-native') as typeof import('@testing-library/react-native');
  const services = require('../../../../harness/services') as typeof import('../../../../harness/services');
  today(new Date(2025, 10, 8, 12));
  const view = await renderHook(() =>
    useDailyAllowanceHint({
      createdAt: '2025-11-08T10:00:00',
      amount: '30',
      original: {amount: 30, date: '2025-11-08T10:00:00'},
    }),
  );
  await act(() => Promise.resolve());
  // The day's 40 holds this entry's 30: 10 other, 30 typed.
  expect(view.result.current?.dailyRemaining).toBeCloseTo(3000 / 23 - 40, 2);
  // A refund of 5 on this entry is written: the day's spend is 35 now.
  mockSpend.spentOnDay = 35;
  await act(async () => {
    const userId = await services.createUser('Ravi', '');
    const food = await services.createCategory('Food', userId, null, null, 'expense');
    const lunch = await services.createExpense(userId, 'Lunch', 30, '', food, '2025-11-08T10:00:00');
    const {createRefund} =
      require('../../../../../src/data/services/refundService') as typeof import('../../../../../src/data/services/refundService');
    await createRefund(lunch, {amount: 5, date: '2025-11-08T11:00:00', note: ''});
    jest.advanceTimersByTime(1);
  });
  await act(() => Promise.resolve());
  expect(view.result.current?.dailyRemaining).toBeCloseTo(3000 / 23 - 35, 2);
});
