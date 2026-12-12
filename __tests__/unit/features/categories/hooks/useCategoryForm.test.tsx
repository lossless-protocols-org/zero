/**
 * M32 review (v2.7.1): seeded names are stored in English and shown
 * translated, so the duplicate check (B2) and the suggestion chips compare
 * against both — otherwise "Comida" typed by hand sits beside the seeded
 * "Food" shown as "Comida", two rows that look the same.
 *
 * The real store, services, providers and LokiJS database; the copy is the
 * shared key mock with two Spanish names.
 */
import {act} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCategories, selectCategoryData} from '../../../../../src/store/slices/categoryDataSlice';
import {useCategoryForm} from '../../../../../src/features/categories/hooks/useCategoryForm';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

beforeAll(async () => {
  setMockTranslations({'defaultCategories.food': 'Comida', 'defaultCategories.travel': 'Viajes'});
  await services.deleteAllData();
  store.dispatch(resetSession());
  const userId = await services.createUser('Ravi', '');
  await services.createCategory('Food', userId, 'utensils-crossed', '#111111', 'expense');
  await services.createCategory('Rent', userId, 'house', '#222222', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCategories());
});

const mount = async () => (await renderHookInApp(() => useCategoryForm())).result;

const typed = async (name: string) => {
  const form = await mount();
  await act(() => form.current.setCategoryName(name));
  return form.current;
};

it('refuses the translation of a seeded category the user already has', async () => {
  expect((await typed('comida')).isDuplicate).toBe(true);
  expect((await typed('Food')).isDuplicate).toBe(true);
  expect((await typed('Viajes')).isDuplicate).toBe(false);
});

it('does not suggest a seeded category the user already has', async () => {
  const names = (await mount()).current.filteredCategories.map(c => c.name);
  expect(names).not.toContain('Food');
  expect(names).toContain('Travel');
});

it('also suggests the add form’s own names (canvas a-cat-add), except one the user already has', async () => {
  const names = (await mount()).current.filteredCategories.map(c => c.name);
  expect(names).toEqual(expect.arrayContaining(['Pets', 'Insurance', 'Fitness', 'Personal care', 'Electronics']));
  expect(names).not.toContain('Rent');
});

it('refuses a category name of only spaces when adding and when renaming', async () => {
  expect((await typed('   ')).isValid).toBe(false);
  const rent = selectCategoryData(store.getState()).find(category => category.name === 'Rent');
  expect(rent).toBeDefined();
  // Safe: asserted defined on the line above.
  const form = (await renderHookInApp(() => useCategoryForm(rent!))).result;
  await act(() => form.current.setCategoryName('   '));
  expect(form.current.isValid).toBe(false);
});

it('says nothing about a blank name while default chips are picked, and the usual errors otherwise', async () => {
  const form = await mount();
  expect(form.current.nameSchema.issues('')).not.toEqual([]);
  const [chip] = form.current.filteredCategories;
  expect(chip).toBeDefined();
  // Safe: asserted defined on the line above.
  await act(() => form.current.toggleCategorySelection(chip!));
  expect(form.current.nameSchema.issues('')).toEqual([]);
  expect(form.current.nameSchema.issues('   ')).toEqual([]);
  // A typed name is still checked: it is saved alongside the chips.
  expect(form.current.nameSchema.issues('-')).not.toEqual([]);
});
