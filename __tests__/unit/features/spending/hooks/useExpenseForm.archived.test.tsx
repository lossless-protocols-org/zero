/**
 * F70 (manual 2026-12, A-026, CAT-024): editing an entry whose category was
 * archived showed no category at all: the form re-selected it only from the
 * active ones, so no chip was chosen and nothing said Gym. Real store,
 * services and LokiJS database.
 */
import {act} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {softDeleteCategoryById} from '../../../../../src/data/services/categoryService';
import {useExpenseForm} from '../../../../../src/features/spending/hooks/useExpenseForm';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';
import {periodFor, periodKeyOf} from '../../../../../src/domain/period';
import {getISODateTime} from '../../../../../src/domain/dates';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

let userId = '';
let gym = '';

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
  gym = await services.createCategory('Gym', userId, 'dumbbell', '#222222', 'expense');
  await services.createExpense(userId, 'Fee', 300, '', gym, getISODateTime());
  await softDeleteCategoryById(gym);
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
});

const editForm = async () => {
  const [fee] = await services.getAllExpensesByMonth(userId, periodFor(periodKeyOf(new Date())));
  if (!fee) {
    throw new Error('no expense seeded');
  }
  return (await renderHookInApp(() => useExpenseForm(fee))).result;
};

it('keeps an archived category selected and shown when editing its entry', async () => {
  const form = await editForm();
  expect(form.current.selectedCategories.map(c => c.name)).toEqual(['Gym']);
  expect(form.current.quickCategories.map(c => c.name)).toContain('Gym');
  // Saving keeps it: the entry is not moved to another category.
  expect(form.current.isValid).toBe(true);
  await act(() => form.current.save());
  const [fee] = await services.getAllExpensesByMonth(userId, periodFor(periodKeyOf(new Date())));
  expect(fee?.category?.id).toBe(gym);
});

it('offers the archived category only to the entry that has it', async () => {
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  expect(form.current.quickCategories.map(c => c.name)).toEqual(['Food']);
});
