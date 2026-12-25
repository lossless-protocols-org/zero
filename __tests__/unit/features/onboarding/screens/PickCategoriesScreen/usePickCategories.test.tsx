/**
 * Onboarding's categories step: coming back from the currency step and
 * continuing again works, and creates each pick once. Continue used to stay
 * disabled after the first success, and a second pass would now be refused by
 * the duplicate-name rule (audit 2026-11-08 §4.3).
 *
 * The real store, services, providers and LokiJS database; navigation is the
 * one stand-in (no navigator under test).
 */
import {act} from '@testing-library/react-native';
import {store} from '../../../../../../src/store/store';
import {resetSession} from '../../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../../src/store/slices/userIdSlice';
import {usePickCategories} from '../../../../../../src/features/onboarding/screens/PickCategoriesScreen/usePickCategories';
import * as services from '../../../../../harness/services';
import {renderHookInApp} from '../../../../../harness/render';

const mockNavigate = jest.fn();
jest.mock('../../../../../../src/platform/navigationUtils', () => ({
  navigate: (name: string) => mockNavigate(name),
  goBack: jest.fn(),
}));
jest.mock('react-i18next', () => require('../../../../../harness/mocks/reactI18next'));

it('continuing, going back and continuing again creates each pick once and keeps Continue working', async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  const userId = await services.createUser('Asha', '');
  await store.dispatch(fetchUserData());
  const {result: step} = await renderHookInApp(() => usePickCategories());

  await act(() => step.current.toggleCategorySelection({name: 'Food'}));
  await act(() => step.current.toggleCategorySelection({name: 'Fuel'}));
  await act(() => step.current.handleSubmit());
  expect(step.current.isSubmitting).toBe(false);
  // Back from the currency step: the screen is still mounted with the same picks.
  await act(() => step.current.handleSubmit());

  expect(mockNavigate.mock.calls).toEqual([['ChooseCurrencyScreen'], ['ChooseCurrencyScreen']]);
  const names = (await services.getAllCategoriesByUserId(userId, 'expense')).map(c => c.name);
  expect(names).toEqual(['Food', 'Fuel']);
});

describe('ONB-1: a new user always leaves this step with an expense category', () => {
  const start = async () => {
    mockNavigate.mockClear();
    await services.deleteAllData();
    store.dispatch(resetSession());
    const userId = await services.createUser('Asha', '');
    await store.dispatch(fetchUserData());
    const {result: step} = await renderHookInApp(() => usePickCategories());
    return {userId, step};
  };
  const expenseNames = async (userId: string) =>
    (await services.getAllCategoriesByUserId(userId, 'expense')).map(c => c.name);

  it('Continue with none picked keeps "Other", so Add can save an expense', async () => {
    const {userId, step} = await start();
    await act(() => step.current.handleSubmit());
    expect(mockNavigate.mock.calls).toEqual([['ChooseCurrencyScreen']]);
    expect(await expenseNames(userId)).toEqual(['Other']);
  });

  it('Skip keeps "Other" too, and once only when the step is passed twice', async () => {
    const {userId, step} = await start();
    await act(() => step.current.handleSkip());
    await act(() => step.current.handleSkip());
    expect(mockNavigate.mock.calls).toEqual([['ChooseCurrencyScreen'], ['ChooseCurrencyScreen']]);
    expect(await expenseNames(userId)).toEqual(['Other']);
  });

  it('no fallback beside a pick; Skip after a pick means none of the picks (ONB-106)', async () => {
    const {userId, step} = await start();
    await act(() => step.current.toggleCategorySelection({name: 'Food'}));
    await act(() => step.current.handleSubmit());
    expect(await expenseNames(userId)).toEqual(['Food']);
    // Back, then Skip: Food was made by the first Continue and is not wanted any more (S-015).
    await act(() => step.current.handleSkip());
    expect(await expenseNames(userId)).toEqual(['Other']);
  });

  it('a pick after a Skip takes the place of "Other"', async () => {
    const {userId, step} = await start();
    await act(() => step.current.handleSkip());
    await act(() => step.current.toggleCategorySelection({name: 'Food'}));
    await act(() => step.current.handleSubmit());
    expect(await expenseNames(userId)).toEqual(['Food']);
  });
});

// S-015 (run 2026-12-25, ONB-107): Food and Travel, Continue, back from the currency step, Travel
// unpicked, Continue: Travel was still there at the end. Each Continue only added.
describe('S-015: the categories are the ones picked at the last Continue', () => {
  const start = async () => {
    mockNavigate.mockClear();
    await services.deleteAllData();
    store.dispatch(resetSession());
    const userId = await services.createUser('Asha', '');
    await store.dispatch(fetchUserData());
    return userId;
  };
  const expenseNames = async (userId: string) =>
    (await services.getAllCategoriesByUserId(userId, 'expense')).map(c => c.name);

  it('a category unpicked after coming back is taken away again', async () => {
    const userId = await start();
    const {result: step} = await renderHookInApp(() => usePickCategories());
    await act(() => step.current.toggleCategorySelection({name: 'Food'}));
    await act(() => step.current.toggleCategorySelection({name: 'Travel'}));
    await act(() => step.current.handleSubmit());
    expect(await expenseNames(userId)).toEqual(['Food', 'Travel']);

    await act(() => step.current.toggleCategorySelection({name: 'Travel'}));
    await act(() => step.current.handleSubmit());

    expect(await expenseNames(userId)).toEqual(['Food']);
    expect(mockNavigate.mock.calls).toEqual([['ChooseCurrencyScreen'], ['ChooseCurrencyScreen']]);
  });

  it('one more picked after coming back is added, and the first is kept as it was (same row)', async () => {
    const userId = await start();
    const {result: step} = await renderHookInApp(() => usePickCategories());
    await act(() => step.current.toggleCategorySelection({name: 'Food'}));
    await act(() => step.current.handleSubmit());
    const [food] = await services.getAllCategoriesByUserId(userId, 'expense');

    await act(() => step.current.toggleCategorySelection({name: 'Travel'}));
    await act(() => step.current.handleSubmit());

    const after = await services.getAllCategoriesByUserId(userId, 'expense');
    expect(after.map(c => c.name)).toEqual(['Food', 'Travel']);
    expect(after[0]?.id).toBe(food?.id);
  });

  it('back to the name step and on again: the step opens with no picks, and the earlier ones do not stay', async () => {
    const userId = await start();
    const first = await renderHookInApp(() => usePickCategories());
    await act(() => first.result.current.toggleCategorySelection({name: 'Food'}));
    await act(() => first.result.current.toggleCategorySelection({name: 'Travel'}));
    await act(() => first.result.current.handleSubmit());
    // Back twice leaves the step; Continue on the name step opens it anew.
    await first.unmount();
    const {result: step} = await renderHookInApp(() => usePickCategories());
    await act(() => step.current.toggleCategorySelection({name: 'Gifts'}));
    await act(() => step.current.handleSubmit());

    expect(await expenseNames(userId)).toEqual(['Gifts']);
  });

  it('a category something already names is never taken away', async () => {
    const userId = await start();
    const {result: step} = await renderHookInApp(() => usePickCategories());
    await act(() => step.current.toggleCategorySelection({name: 'Food'}));
    await act(() => step.current.toggleCategorySelection({name: 'Travel'}));
    await act(() => step.current.handleSubmit());
    const travel = (await services.getAllCategoriesByUserId(userId, 'expense')).find(c => c.name === 'Travel');
    await services.createExpense(userId, 'Train', 120, '', travel?.id ?? '', '2026-11-02T08:00:00');

    await act(() => step.current.toggleCategorySelection({name: 'Travel'}));
    await act(() => step.current.handleSubmit());

    expect(await expenseNames(userId)).toEqual(['Food', 'Travel']);
    expect(mockNavigate).toHaveBeenCalledTimes(2);
  });

  it('income categories and archived ones are left alone', async () => {
    const userId = await start();
    const incomeBefore = (await services.getAllCategoriesByUserId(userId, 'income')).map(c => c.name);
    const oldId = await services.createCategory('Old', userId, null, null, 'expense');
    await services.softDeleteCategoryById(oldId);
    const {result: step} = await renderHookInApp(() => usePickCategories());
    await act(() => step.current.toggleCategorySelection({name: 'Food'}));
    await act(() => step.current.handleSubmit());
    await act(() => step.current.toggleCategorySelection({name: 'Food'}));
    await act(() => step.current.toggleCategorySelection({name: 'Travel'}));
    await act(() => step.current.handleSubmit());

    const expense = await services.getAllCategoriesByUserId(userId, 'expense');
    expect(expense.filter(c => c.categoryStatus !== false).map(c => c.name)).toEqual(['Travel']);
    expect(expense.some(c => c.id === oldId)).toBe(true);
    expect((await services.getAllCategoriesByUserId(userId, 'income')).map(c => c.name)).toEqual(incomeBefore);
  });
});
