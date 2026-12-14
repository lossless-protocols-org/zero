/**
 * M7 (audit 2026-11-29): Save had no re-entry guard. Two taps in the same
 * frame both passed `isValid` and both wrote: with Repeat on (3.0) that made
 * two rules that both post from then on. The guard is a ref, so it holds
 * before React renders again. Real store, services and LokiJS database.
 */
import {act} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {useExpenseForm} from '../../../../../src/features/spending/hooks/useExpenseForm';
import * as expenseService from '../../../../../src/data/services/expenseService';
import {getRules} from '../../../../../src/data/services/recurringService';
import {database} from '../../../../../src/data/database/database';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
// The failure alert waits for a tap that never comes here; reported is all this needs.
const mockReport = jest.fn(async (_error: unknown) => undefined);
jest.mock('../../../../../src/ui/hooks/useReportFailure', () => ({useReportSaveFailure: () => mockReport}));
jest.mock('../../../../../src/pro/producers', () => ({rerunProducers: jest.fn(async () => undefined)}));

let userId = '';

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await services.createCategory('Subscriptions', userId, 'tv', '#111111', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.restoreAllMocks();
});

const fill = async (form: {current: ReturnType<typeof useExpenseForm>}) => {
  await act(() => form.current.setExpenseTitle('Netflix'));
  await act(() => form.current.setExpenseAmount('199'));
  const [category] = form.current.categories;
  if (!category) {
    throw new Error('no category seeded');
  }
  await act(() => form.current.toggleCategorySelection(category));
};

/** Two taps before the form renders again: both calls on the same render's `save`. */
const doubleTap = async (form: {current: ReturnType<typeof useExpenseForm>}) => {
  const {save} = form.current;
  await act(async () => {
    await Promise.all([save(), save()]);
  });
};

const expenseCount = () => database.get('expenses').query().fetchCount();

it('two quick taps with Repeat on make one rule and one expense', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await fill(form);
  await act(() => form.current.repeat.setChoice('monthly'));
  expect(form.current.isValid).toBe(true);
  await doubleTap(form);
  expect(await getRules(userId)).toHaveLength(1);
  expect(await expenseCount()).toBe(1);
});

it('two quick taps without Repeat make one expense', async () => {
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await fill(form);
  await doubleTap(form);
  expect(await expenseCount()).toBe(1);
});

it('a failed save lets the user try again', async () => {
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await fill(form);
  const create = jest.spyOn(expenseService, 'createExpense').mockRejectedValueOnce(new Error('disk full'));
  await act(() => form.current.save());
  expect(mockReport).toHaveBeenCalledTimes(1);
  expect(await expenseCount()).toBe(0);
  create.mockRestore();
  await act(() => form.current.save());
  expect(await expenseCount()).toBe(1);
});

// Device pass 2026-12-06 (Moto F9 shots): Add spent opens with the amount focused (D-G); closing the keyboard
// on the untouched field showed "Amount must be at least 0.01." before anything was typed.
it('closing the keyboard on an untouched amount shows no error; a typed amount that is too small still does', async () => {
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await act(() => form.current.handleAmountBlur());
  expect(form.current.expenseAmountError).toEqual([]);
  await act(() => form.current.setExpenseAmount('0'));
  await act(() => form.current.handleAmountBlur());
  expect(form.current.expenseAmountError.length).toBeGreaterThan(0);
});
