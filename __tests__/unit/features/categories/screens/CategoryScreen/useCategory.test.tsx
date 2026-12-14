/**
 * The categories tab lists income categories as the tier shows them (3.0):
 * one without Pro. That one is the only one there is to the user, so it
 * cannot be deleted, whatever a restored backup holds unlisted.
 */
import {act, waitFor} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {store} from '../../../../../../src/store/store';
import {resetSession} from '../../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../../src/store/slices/userIdSlice';
import {fetchCategories} from '../../../../../../src/store/slices/categoryDataSlice';
import {database} from '../../../../../../src/data/database/database';
import {defaultIncomeCategoryId} from '../../../../../../src/data/database/defaultIncomeCategory';
import {useCategory} from '../../../../../../src/features/categories/screens/CategoryScreen/useCategory';
import * as services from '../../../../../harness/services';
import {seedCategory} from '../../../../../harness/seedCategory';
import * as categoryService from '../../../../../../src/data/services/categoryService';
import {seedIncomeCategory} from '../../../../../harness/incomeCategories';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../../../../../harness/mocks/dialogs';
import {resetEntitlement, setEntitlement} from '../../../../../harness/mocks/entitlement';
import {renderHookInApp} from '../../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../../src/ui/context/DialogContext', () =>
  require('../../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../../src/pro/entitlementStore', () =>
  require('../../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

let userId = '';
let primary = '';

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Asha', '');
  primary = defaultIncomeCategoryId(userId);
  await seedIncomeCategory(userId, 'freelance', {name: 'Freelance', sortOrder: 20});
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCategories());
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  resetDialogs();
});

const active = async (id: string) => (await services.getCategoryById(id))?.categoryStatus;

it('without Pro, lists the one income category and refuses to delete it, asking nothing', async () => {
  const {result} = await renderHookInApp(() => useCategory());
  expect(result.current.incomeCategories.map(c => c.id)).toEqual([primary]);
  await act(() => result.current.handleDelete(primary));
  expect(dialogsSaid()).toEqual(['info: categories.lastIncomeCategory']);
  expect(await active(primary)).toBe(true);
  expect(await active('freelance')).toBe(true);
});

it('with Pro, lists both, and one of them may go', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const {result} = await renderHookInApp(() => useCategory());
  expect(result.current.incomeCategories.map(c => c.id)).toEqual([primary, 'freelance']);
  answerNextDialog(true);
  await act(() => result.current.handleDelete('freelance'));
  // Unused, so deleted for good (C20), not archived.
  await waitFor(async () => expect(await services.getCategoryById('freelance')).toBeNull());
});

it('with Pro, explains why the only income category cannot be removed, before asking anything', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  await services.softDeleteCategoryById('freelance');
  await store.dispatch(fetchCategories());
  await services.createIncome(userId, {categoryId: primary, amount: 900, date: '2026-11-04', note: ''});
  const {result} = await renderHookInApp(() => useCategory());
  expect(result.current.incomeCategories.map(c => c.id)).toEqual([primary]);
  await act(() => result.current.handleDelete(primary));
  await act(() => result.current.handleArchive(primary));
  expect(dialogsSaid()).toEqual(['info: categories.lastIncomeCategory', 'info: categories.lastIncomeCategory']);
  expect(await active(primary)).toBe(true);
});

describe('deleting a category that entries use asks where they should go (canvas a-cat-actions)', () => {
  type MergePayload = {name: string; uses: number; categories: Array<{id: string}>; onSelect: (id: string) => void};
  const mergeSheet = () => {
    const call = jest.mocked(SheetManager.show).mock.calls.find(([id]) => id === 'category-merge-sheet');
    return call?.[1]?.payload as MergePayload | undefined; // the payload the hook passed for this sheet
  };
  let food = '';
  let fuel = '';
  beforeEach(async () => {
    jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
    food = await services.createCategory('Food', userId, null, null, 'expense');
    fuel = await services.createCategory('Fuel', userId, null, null, 'expense');
    await store.dispatch(fetchCategories());
  });
  afterEach(() => jest.restoreAllMocks());

  it('offers the other categories of its kind, then merges into the one picked once the user agrees', async () => {
    const lunch = await services.createExpense(userId, 'Lunch', 120, '', food, '2026-11-02');
    const {result} = await renderHookInApp(() => useCategory());
    await act(() => result.current.handleDelete(food));
    expect(dialogsSaid()).toEqual([]);
    const payload = mergeSheet();
    expect(payload?.uses).toBe(1);
    expect(payload?.categories.map(c => c.id)).toEqual([fuel]);

    answerNextDialog(true);
    await act(async () => payload?.onSelect(fuel));
    await waitFor(async () => expect(await services.getCategoryById(food)).toBeNull());
    expect(dialogsSaid()).toEqual(['warning: categories.mergeConfirm']);
    expect((await services.getExpenseById(lunch))?.categoryId).toBe(fuel);
  });

  it('changes nothing when the merge is not confirmed', async () => {
    await services.createExpense(userId, 'Lunch', 120, '', food, '2026-11-02');
    const {result} = await renderHookInApp(() => useCategory());
    await act(() => result.current.handleDelete(food));
    answerNextDialog(false);
    await act(async () => mergeSheet()?.onSelect(fuel));
    expect(await active(food)).toBe(true);
  });

  it('an unused category is only confirmed and deleted for good: nothing to move', async () => {
    const {result} = await renderHookInApp(() => useCategory());
    answerNextDialog(true);
    await act(() => result.current.handleDelete(food));
    expect(mergeSheet()).toBeUndefined();
    expect(dialogsSaid()).toEqual(['warning: category.deleteUnusedConfirm']);
    await waitFor(async () => expect(await services.getCategoryById(food)).toBeNull());
  });

  // Phase 4 review: an entry made for it while "Delete?" was up (a widget entry saved, say) made the
  // delete refuse it ('inUse'), and that read as "couldn't save". It now asks where its entries go.
  it('a category that gains an entry while Delete is asked offers merge or Archive, not a failure', async () => {
    const {result} = await renderHookInApp(() => useCategory());
    jest.spyOn(categoryService, 'countCategoryUses').mockResolvedValueOnce(0); // unused when Delete was asked
    await services.createExpense(userId, 'Lunch', 120, '', food, '2026-11-02'); // then an entry lands
    answerNextDialog(true);
    await act(() => result.current.handleDelete(food));
    expect(dialogsSaid()).toEqual(['warning: category.deleteUnusedConfirm']);
    expect(mergeSheet()?.uses).toBe(1);
    expect(await active(food)).toBe(true);
  });
});

/**
 * M14b (owner, 29 Nov 2026): a used category can be archived again, as in
 * 2.8. Merge stays its own action. Archived, it leaves the pickers (the
 * store's active list), its entries stay, and it is listed under Archived to
 * be brought back.
 */
describe('archive and bring back (M14b)', () => {
  type MergePayload = {onSelect: (id: string) => void; onArchive?: () => void};
  const mergeSheet = () => {
    const call = jest.mocked(SheetManager.show).mock.calls.find(([id]) => id === 'category-merge-sheet');
    return call?.[1]?.payload as MergePayload | undefined; // the payload the hook passed for this sheet
  };
  let food = '';
  let fuel = '';
  beforeEach(async () => {
    jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
    food = await services.createCategory('Food', userId, null, null, 'expense');
    fuel = await services.createCategory('Fuel', userId, null, null, 'expense');
    await store.dispatch(fetchCategories());
  });
  afterEach(() => jest.restoreAllMocks());

  const ids = (list: ReadonlyArray<{id: string}>) => list.map(c => c.id);

  it('archives a used category once the user agrees: gone from the lists, entries kept, listed as archived', async () => {
    const lunch = await services.createExpense(userId, 'Lunch', 120, '', food, '2026-11-02');
    const {result} = await renderHookInApp(() => useCategory());
    answerNextDialog(true);
    await act(() => result.current.handleArchive(food));
    await act(() => store.dispatch(fetchCategories())); // what the session follower does
    await waitFor(() => expect(ids(result.current.archivedCategories)).toEqual([food]));
    expect(dialogsSaid()).toEqual(['warning: categories.archiveConfirm']);
    expect(ids(result.current.categories)).toEqual([fuel]);
    expect((await services.getExpenseById(lunch))?.categoryId).toBe(food);
  });

  it('changes nothing when the archive is not confirmed', async () => {
    const {result} = await renderHookInApp(() => useCategory());
    answerNextDialog(false);
    await act(() => result.current.handleArchive(food));
    expect(await active(food)).toBe(true);
  });

  it('deleting a used category offers Archive beside the merge, and archiving there merges nothing', async () => {
    const lunch = await services.createExpense(userId, 'Lunch', 120, '', food, '2026-11-02');
    const {result} = await renderHookInApp(() => useCategory());
    await act(() => result.current.handleDelete(food));
    const payload = mergeSheet();
    expect(payload?.onArchive).toBeDefined();
    answerNextDialog(true);
    await act(async () => payload?.onArchive?.());
    await waitFor(async () => expect(await active(food)).toBe(false));
    expect((await services.getExpenseById(lunch))?.categoryId).toBe(food);
    expect(await services.getCategoryById(fuel)).not.toBeNull();
  });

  it('a used category with nothing to merge into can still be archived (no dead end)', async () => {
    await services.softDeleteCategoryById(fuel);
    await store.dispatch(fetchCategories());
    await services.createExpense(userId, 'Lunch', 120, '', food, '2026-11-02');
    const {result} = await renderHookInApp(() => useCategory());
    answerNextDialog(true);
    await act(() => result.current.handleDelete(food));
    expect(mergeSheet()).toBeUndefined();
    expect(dialogsSaid()).toEqual(['warning: categories.archiveNoOther']);
    await waitFor(async () => expect(await active(food)).toBe(false));
  });

  it('brings an archived category back into the lists', async () => {
    await services.createExpense(userId, 'Lunch', 120, '', food, '2026-11-02');
    await services.softDeleteCategoryById(food);
    await store.dispatch(fetchCategories());
    const {result} = await renderHookInApp(() => useCategory());
    await waitFor(() => expect(ids(result.current.archivedCategories)).toEqual([food]));
    answerNextDialog(true);
    await act(() => result.current.handleUnarchive(food));
    await act(() => store.dispatch(fetchCategories())); // what the session follower does
    await waitFor(() => expect(ids(result.current.categories).sort()).toEqual([food, fuel].sort()));
    await waitFor(() => expect(result.current.archivedCategories).toEqual([]));
    expect(dialogsSaid()).toEqual(['warning: categories.unarchiveConfirm']);
  });

  it('says so, and changes nothing, when an active category already has its name', async () => {
    await services.createExpense(userId, 'Lunch', 120, '', food, '2026-11-02');
    await services.softDeleteCategoryById(food);
    // An active twin, as older data can hold. Written straight to the table: since launch item
    // A-05 the service refuses a new category that takes an archived one's name.
    await seedCategory(database, 'twin', {userId, name: 'food'});
    await store.dispatch(fetchCategories());
    const {result} = await renderHookInApp(() => useCategory());
    await waitFor(() => expect(ids(result.current.archivedCategories)).toEqual([food]));
    answerNextDialog(true);
    await act(() => result.current.handleUnarchive(food));
    expect(dialogsSaid()).toEqual(['warning: categories.unarchiveConfirm', 'info: categories.unarchiveNameTaken']);
    expect(await active(food)).toBe(false);
  });

  it('without Pro, archived income categories are not offered back (Free has one income category)', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    await services.createIncome(userId, {categoryId: 'freelance', amount: 900, date: '2026-11-04', note: ''});
    const {result} = await renderHookInApp(() => useCategory());
    answerNextDialog(true);
    await act(() => result.current.handleArchive('freelance'));
    await act(() => store.dispatch(fetchCategories())); // what the session follower does
    await waitFor(() => expect(ids(result.current.archivedIncomeCategories)).toEqual(['freelance']));
    await act(async () => resetEntitlement());
    await waitFor(() => expect(result.current.archivedIncomeCategories).toEqual([]));
  });

  it('owner: an unused category removed with Delete is not listed under Archived', async () => {
    const {result} = await renderHookInApp(() => useCategory());
    answerNextDialog(true);
    await act(() => result.current.handleDelete(food)); // unused: confirmed and deleted for good (C20)
    await waitFor(async () => expect(await services.getCategoryById(food)).toBeNull());
    await act(() => store.dispatch(fetchCategories()));
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 20)));
    expect(result.current.archivedCategories).toEqual([]);
  });

  it('C20: an archived category stays listed when its last entry goes, to be brought back', async () => {
    const lunch = await services.createExpense(userId, 'Lunch', 120, '', food, '2026-11-02');
    await services.softDeleteCategoryById(food);
    await store.dispatch(fetchCategories());
    const {result} = await renderHookInApp(() => useCategory());
    await waitFor(() => expect(ids(result.current.archivedCategories)).toEqual([food]));
    await act(() => services.deleteExpenseById(lunch));
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 20)));
    expect(ids(result.current.archivedCategories)).toEqual([food]);
  });

  it('lists an unused archived category under Archived so it can be brought back', async () => {
    const {result} = await renderHookInApp(() => useCategory());
    answerNextDialog(true);
    await act(() => result.current.handleArchive(food)); // nothing names Food
    await act(() => store.dispatch(fetchCategories())); // what the session follower does
    await waitFor(() => expect(ids(result.current.archivedCategories)).toEqual([food]));
    expect(dialogsSaid()).toEqual(['warning: categories.archiveConfirm']);
  });
});
