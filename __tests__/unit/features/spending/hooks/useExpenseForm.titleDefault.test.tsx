/**
 * D-G (owner, Phase 0 ruling 2026-12-04; P5-F1, P5-J1): Add spent puts the
 * amount first and the title is optional. An empty (or blank) title saves the
 * category's name, cut to the title's 25 characters as the quick-add sheet
 * does (useQuickAdd), so search, CSV export and the widget always have a
 * title and a later edit of the row is never blocked by the 25 rule. Covers
 * the three save paths: a new expense, a new rule (Repeat) and an edit.
 * Real store, services and LokiJS database.
 */
import {act} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {useExpenseForm} from '../../../../../src/features/spending/hooks/useExpenseForm';
import {getRules} from '../../../../../src/data/services/recurringService';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';
import {periodFor, periodKeyOf} from '../../../../../src/domain/period';
import {getISODateTime} from '../../../../../src/domain/dates';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/pro/producers', () => ({rerunProducers: jest.fn(async () => undefined)}));

/** 40 characters: the longest a category name may be (validationSchema CATEGORY_NAME_MAX). */
const LONG_NAME = 'Groceries and household things for home';

let userId = '';

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await services.createCategory('Tiffin', userId, 'pizza', '#111111', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
});
afterEach(async () => {
  await act(async () => resetEntitlement());
});

const thisMonth = () => services.getAllExpensesByMonth(userId, periodFor(periodKeyOf(new Date())));

const pick = async (form: {current: ReturnType<typeof useExpenseForm>}, name: string) => {
  const category = form.current.categories.find(c => c.name === name);
  if (!category) {
    throw new Error(`no category ${name}`);
  }
  await act(() => form.current.toggleCategorySelection(category));
};

it('an amount and a category are enough: Add is allowed with no title', async () => {
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await act(() => form.current.setExpenseAmount('130'));
  await pick(form, 'Tiffin');
  expect(form.current.isValid).toBe(true);
});

it('adding with no title saves the category name as the title', async () => {
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await act(() => form.current.setExpenseAmount('130'));
  await pick(form, 'Tiffin');
  await act(() => form.current.save());
  expect((await thisMonth()).map(e => [e.title, e.amount])).toEqual([['Tiffin', 130]]);
});

it('a blank title (spaces) counts as no title', async () => {
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await act(() => form.current.setExpenseTitle('   '));
  await act(() => form.current.setExpenseAmount('130'));
  await pick(form, 'Tiffin');
  await act(() => form.current.save());
  expect((await thisMonth()).map(e => e.title)).toEqual(['Tiffin']);
});

it('a typed title is kept as typed', async () => {
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await act(() => form.current.setExpenseTitle('Zepto'));
  await act(() => form.current.setExpenseAmount('223'));
  await pick(form, 'Tiffin');
  await act(() => form.current.save());
  expect((await thisMonth()).map(e => e.title)).toEqual(['Zepto']);
});

it('a 40-character category name is cut to the 25 a title may have', async () => {
  await services.createCategory(LONG_NAME, userId, 'cart', '#222222', 'expense');
  await store.dispatch(fetchCategories());
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await act(() => form.current.setExpenseAmount('900'));
  await pick(form, LONG_NAME);
  await act(() => form.current.save());
  expect((await thisMonth()).map(e => e.title)).toEqual([LONG_NAME.slice(0, 25)]);
});

it('a repeating entry with no title names its rule after the category', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const form = (await renderHookInApp(() => useExpenseForm())).result;
  await act(() => form.current.setExpenseAmount('499'));
  await pick(form, 'Tiffin');
  await act(() => form.current.repeat.setChoice('monthly'));
  expect(form.current.isValid).toBe(true);
  await act(() => form.current.save());
  expect((await getRules(userId)).map(r => r.title)).toEqual(['Tiffin']);
});

it('editing: clearing the title saves the category name', async () => {
  const [tiffin] = await services.getAllCategoriesByUserId(userId, 'expense');
  if (!tiffin) {
    throw new Error('no category seeded');
  }
  await services.createExpense(userId, 'Lunch', 250, '', tiffin.id, getISODateTime());
  const [editing] = await thisMonth();
  if (!editing) {
    throw new Error('no expense seeded');
  }
  const form = (await renderHookInApp(() => useExpenseForm(editing))).result;
  await act(() => form.current.setExpenseTitle(''));
  expect(form.current.isValid).toBe(true);
  await act(() => form.current.save());
  expect((await thisMonth()).map(e => [e.title, e.amount])).toEqual([['Tiffin', 250]]);
});
