/**
 * Budget save: a recurring save is two writes. When the second one fails the
 * first has landed, so the screen must refetch rather than keep the old value
 * under a "not saved" alert. With no user loaded the sheet used to close as
 * if it had saved.
 *
 * X1 / B4 (design audit 2026-12): removing a recurring budget asks "this
 * month only" or "from this month on"; a backdrop tap used to answer "this
 * month only" and remove it. A dismiss now removes nothing. F11: the two
 * answers are options ("This month only", "From October 2026 on") with
 * their own Cancel, which removes nothing either.
 */
import {renderHook} from '@testing-library/react-native';
import {useBudgetActions} from '../../../../src/ui/hooks/useBudgetActions';
import {answerNextDialog, dialogsShown, resetDialogs} from '../../../harness/mocks/dialogs';

const mockReportFailure = jest.fn((_error: unknown) => Promise.resolve());
const mockDispatch = jest.fn();
const mockUserId = {current: 'u1'};
const mockUpsertBudget = jest.fn(() => Promise.resolve());
const mockDeleteMonthOverride = jest.fn(() => Promise.reject(new Error('disk I/O error')));

jest.mock('../../../../src/ui/hooks/useReportFailure', () => ({useReportFailure: () => mockReportFailure}));
jest.mock('../../../../src/store/hooks', () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: () => mockUserId.current,
}));
jest.mock('../../../../src/store/slices/budgetDataSlice', () => ({
  fetchBudgetsByMonth: (month: string) => ({type: 'fetch', month}),
}));
jest.mock('../../../../src/ui/context/DialogContext', () =>
  require('../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/data/services/budgetService', () => ({
  upsertBudget: () => mockUpsertBudget(),
  deleteMonthOverride: () => mockDeleteMonthOverride(),
  stopRecurringBudgetFrom: (...args: unknown[]) => mockStopRecurring(...args),
  clearBudgetForMonth: (...args: unknown[]) => mockClearMonth(...args),
}));
const mockStopRecurring = jest.fn((..._args: unknown[]) => Promise.resolve());
const mockClearMonth = jest.fn((..._args: unknown[]) => Promise.resolve());

const mountActions = async () => (await renderHook(() => useBudgetActions('2026-10', 'October 2026'))).result;

beforeEach(() => {
  resetDialogs();
  mockStopRecurring.mockClear();
  mockClearMonth.mockClear();
  mockReportFailure.mockClear();
  mockDispatch.mockClear();
  mockUserId.current = 'u1';
});

it('refetches after a partly failed recurring save, then reports it', async () => {
  const actions = await mountActions();
  await actions.current.handleBudgetSave(500, true);
  expect(mockUpsertBudget).toHaveBeenCalled();
  expect(mockDispatch).toHaveBeenCalledWith({type: 'fetch', month: '2026-10'});
  expect(mockReportFailure).toHaveBeenCalledTimes(1);
});

it('reports a save with no user loaded instead of closing silently', async () => {
  mockUserId.current = '';
  const actions = await mountActions();
  await actions.current.handleBudgetSave(500, false);
  expect(mockReportFailure).toHaveBeenCalledTimes(1);
  expect(String(mockReportFailure.mock.calls[0]?.[0])).toContain('user id is empty');
});

describe('removing a recurring budget (X1, B4)', () => {
  it('a dismiss removes nothing', async () => {
    answerNextDialog('dismissed');
    const actions = await mountActions();
    await actions.current.handleBudgetRemove(true);
    expect(mockClearMonth).not.toHaveBeenCalled();
    expect(mockStopRecurring).not.toHaveBeenCalled();
  });

  it('asks with two options and a Cancel; Cancel removes nothing (F11)', async () => {
    answerNextDialog('cancel');
    const actions = await mountActions();
    await actions.current.handleBudgetRemove(true);
    expect(dialogsShown()[0]?.options?.map(option => option.label)).toEqual([
      'sheets.removeThisMonthOnly',
      'sheets.removeFromMonth',
    ]);
    expect(dialogsShown()[0]?.cancelLabel).toBe('common.cancel');
    expect(mockClearMonth).not.toHaveBeenCalled();
    expect(mockStopRecurring).not.toHaveBeenCalled();
  });

  it('"This month only" clears this month', async () => {
    answerNextDialog('month');
    const actions = await mountActions();
    await actions.current.handleBudgetRemove(true);
    expect(mockClearMonth).toHaveBeenCalledTimes(1);
    expect(mockStopRecurring).not.toHaveBeenCalled();
  });

  it('"From {month} on" stops it', async () => {
    answerNextDialog('onward');
    const actions = await mountActions();
    await actions.current.handleBudgetRemove(true);
    expect(mockStopRecurring).toHaveBeenCalledTimes(1);
    expect(mockClearMonth).not.toHaveBeenCalled();
  });
});
