/**
 * Add category with picked chips AND a typed name (audit 2026-12-24).
 * B119 (CATA-107): a chip that has landed is no longer chosen, so a later Add does not make it again.
 * B186 (CATA-104): an invalid typed name keeps Add off even with chips chosen; the name is never lost.
 * B187 (CATA-117): a second tap while a save runs does nothing.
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

beforeEach(async () => {
  resetDialogs();
  jest.mocked(leaveSaved).mockClear();
  await services.deleteAllData();
  store.dispatch(resetSession());
  const userId = await services.createUser('Ravi', '');
  await services.createCategory('Food', userId, 'utensils-crossed', '#111111', 'expense');
  const travelId = await services.createCategory('Travel', userId, 'plane', '#222222', 'expense');
  await services.softDeleteCategoryById(travelId); // archives it
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCategories());
});

const mount = async () => (await renderHookInApp(() => useCategoryForm())).result;
const activeNames = (): string[] =>
  selectCategoryData(store.getState())
    .filter(category => category.categoryStatus)
    .map(category => category.name)
    .sort();
/** Two suggestions that no category holds, active or archived. */
const twoChips = (form: Awaited<ReturnType<typeof mount>>) =>
  form.current.filteredCategories.filter(category => category.name !== 'Travel').slice(0, 2);

it('B119 after Cancel on an archived typed name, the chips that landed are not chosen any more and a new name can be added', async () => {
  const form = await mount();
  const chips = twoChips(form);
  expect(chips).toHaveLength(2);
  for (const chip of chips) {
    await act(() => form.current.toggleCategorySelection(chip));
  }
  await act(() => form.current.setCategoryName('Travel'));
  answerNextDialog(false); // Cancel on "bring the archived one back?"
  await act(() => form.current.save());
  expect(dialogsShown().map(dialog => dialog.message)).toEqual(['validation.archivedCategoryName']);
  expect(leaveSaved).not.toHaveBeenCalled();
  await act(() => store.dispatch(fetchCategories()));
  const chipNames = chips.map(chip => chip.name);
  expect(activeNames()).toEqual(['Food', ...chipNames].sort());
  // They are in the list now and off the suggestions, so nothing is chosen out of sight.
  expect(form.current.selectedCategories).toEqual([]);

  await act(() => form.current.setCategoryName('Zoo'));
  await act(() => form.current.save());
  await act(() => store.dispatch(fetchCategories()));
  expect(dialogsShown().map(dialog => dialog.message)).toEqual(['validation.archivedCategoryName']);
  expect(activeNames()).toEqual(['Food', 'Zoo', ...chipNames].sort());
  expect(leaveSaved).toHaveBeenCalledTimes(1);
});

it('B186 an invalid typed name beside a chosen chip keeps Add off; nothing is added and the name stays', async () => {
  const form = await mount();
  const [chip] = twoChips(form);
  expect(chip).toBeDefined();
  // Safe: asserted defined on the line above.
  await act(() => form.current.toggleCategorySelection(chip!));
  expect(form.current.canSave).toBe(true); // a chip alone, blank name
  await act(() => form.current.setCategoryName('!!!'));
  expect(form.current.canSave).toBe(false);
  await act(() => form.current.save());
  await act(() => store.dispatch(fetchCategories()));
  expect(activeNames()).toEqual(['Food']);
  expect(leaveSaved).not.toHaveBeenCalled();
  expect(form.current.categoryName).toBe('!!!');
});

it('B187 a second tap while the save runs adds nothing more and shows no duplicate message', async () => {
  const form = await mount();
  await act(() => form.current.setCategoryName('Zoo'));
  await act(async () => {
    const save = form.current.save;
    await Promise.all([save(), save()]);
  });
  await act(() => store.dispatch(fetchCategories()));
  expect(dialogsShown()).toEqual([]);
  expect(activeNames()).toEqual(['Food', 'Zoo']);
  expect(leaveSaved).toHaveBeenCalledTimes(1);
});
