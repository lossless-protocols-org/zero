/**
 * A-05 on screen: the service refuses a new category whose name an archived
 * one holds (two of a name would merge in backups). The form says so and
 * offers to bring the archived one back; a picked default chip with that name
 * brings the archived one back too, so a pass over picked chips cannot stop on it.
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

it('A-05 a typed name an archived category holds: says so, and "Bring back" brings that one back', async () => {
  const form = await mount();
  await act(() => form.current.setCategoryName('travel'));
  answerNextDialog(true);
  await act(() => form.current.save());
  const [asked] = dialogsShown();
  expect(asked?.message).toBe('validation.archivedCategoryName');
  expect(asked?.okLabel).toBe('categories.unarchiveOk');
  await act(() => store.dispatch(fetchCategories()));
  expect(activeNames().sort()).toEqual(['Food', 'Travel']);
  // The one brought back, not a second "travel".
  expect(selectCategoryData(store.getState()).filter(c => c.name.toLowerCase() === 'travel')).toHaveLength(1);
  expect(leaveSaved).toHaveBeenCalledTimes(1);
});

it('A-05 "Cancel" leaves the archived one archived and the form open', async () => {
  const form = await mount();
  await act(() => form.current.setCategoryName('Travel'));
  answerNextDialog(false);
  await act(() => form.current.save());
  expect(dialogsShown()).toHaveLength(1);
  await act(() => store.dispatch(fetchCategories()));
  expect(activeNames()).toEqual(['Food']);
  expect(leaveSaved).not.toHaveBeenCalled();
});

it('A-05 a picked chip whose name an archived category holds brings that one back, with no second one', async () => {
  const form = await mount();
  const travel = form.current.filteredCategories.find(category => category.name === 'Travel');
  expect(travel).toBeDefined();
  // Safe: asserted defined on the line above.
  await act(() => form.current.toggleCategorySelection(travel!));
  await act(() => form.current.save());
  expect(dialogsShown()).toHaveLength(0);
  await act(() => store.dispatch(fetchCategories()));
  expect(activeNames().filter(name => name === 'Travel')).toHaveLength(1);
  expect(leaveSaved).toHaveBeenCalledTimes(1);
});

it('A-05 picked chips are all added when none is held by an archived category', async () => {
  const form = await mount();
  const picks = form.current.filteredCategories.slice(0, 3);
  for (const pick of picks) {
    await act(() => form.current.toggleCategorySelection(pick));
  }
  await act(() => form.current.save());
  expect(dialogsShown()).toHaveLength(0);
  await act(() => store.dispatch(fetchCategories()));
  expect(activeNames()).toEqual(expect.arrayContaining(picks.map(pick => pick.name)));
  expect(leaveSaved).toHaveBeenCalledTimes(1);
});
