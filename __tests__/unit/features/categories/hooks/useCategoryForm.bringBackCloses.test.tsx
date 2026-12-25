/**
 * Review of Wave 2, finding 4 (A-05): after a "Bring back" that worked, the form closes on
 * every save path, not only the plain add: chips with a typed name, and a rename.
 * Real LokiJS database.
 */
import {act} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCategories, selectCategoryData} from '../../../../../src/store/slices/categoryDataSlice';
import {useCategoryForm} from '../../../../../src/features/categories/hooks/useCategoryForm';
import {leaveSaved} from '../../../../../src/ui/hooks/useDiscardGuard';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';
import {answerNextDialog, dialogsShown, resetDialogs} from '../../../../harness/mocks/dialogs';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/ui/hooks/useDiscardGuard', () => ({
  ...jest.requireActual('../../../../../src/ui/hooks/useDiscardGuard'),
  leaveSaved: jest.fn(),
}));

let userId = '';
let travelId = '';
beforeEach(async () => {
  resetDialogs();
  jest.mocked(leaveSaved).mockClear();
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCategory('Food', userId, 'utensils-crossed', '#111111', 'expense');
  travelId = await services.createCategory('Travel', userId, 'plane', '#222222', 'expense');
  await services.softDeleteCategoryById(travelId); // archives it
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCategories());
});

const mount = async () => (await renderHookInApp(() => useCategoryForm())).result;
const activeNames = (): string[] =>
  selectCategoryData(store.getState())
    .filter(category => category.categoryStatus)
    .map(category => category.name);

it('chips and a typed archived name: "Bring back" closes the form, chips made, one Travel', async () => {
  const form = await mount();
  const pick = form.current.filteredCategories.find(category => category.name !== 'Travel');
  expect(pick).toBeDefined();
  // Safe: asserted defined on the line above.
  await act(() => form.current.toggleCategorySelection(pick!));
  await act(() => form.current.setCategoryName('Travel'));
  answerNextDialog(true);
  await act(() => form.current.save());
  expect(dialogsShown()[0]?.message).toBe('validation.archivedCategoryName');
  await act(() => store.dispatch(fetchCategories()));
  // Safe: asserted defined above.
  expect(activeNames()).toEqual(expect.arrayContaining(['Travel', pick!.name]));
  expect(leaveSaved).toHaveBeenCalledTimes(1);
});

it('chips and a typed archived name: "Cancel" leaves the form open', async () => {
  const form = await mount();
  await act(() => form.current.toggleCategorySelection(form.current.filteredCategories[0]!)); // Safe: the default list is never empty.
  await act(() => form.current.setCategoryName('Travel'));
  answerNextDialog(false);
  await act(() => form.current.save());
  expect(leaveSaved).not.toHaveBeenCalled();
});

it('a rename to an archived name: "Bring back" brings that one back and closes the form', async () => {
  const food = selectCategoryData(store.getState()).find(category => category.name === 'Food');
  expect(food).toBeDefined();
  // Safe: asserted defined on the line above.
  const form = (await renderHookInApp(() => useCategoryForm(food!))).result;
  await act(() => form.current.setCategoryName('Travel'));
  answerNextDialog(true);
  await act(() => form.current.save());
  expect(dialogsShown()[0]?.message).toBe('validation.archivedCategoryName');
  await act(() => store.dispatch(fetchCategories()));
  expect(activeNames().sort()).toEqual(['Food', 'Travel']);
  expect(leaveSaved).toHaveBeenCalledTimes(1);
});
