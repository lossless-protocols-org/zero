/**
 * The money-in form lists income categories as the tier shows them (3.0):
 * one without Pro, all with it. An entry on a category Free does not list is
 * edited without being moved (law L6): its category goes back unchanged.
 * Real store, services and LokiJS database; the entitlement is set per test.
 */
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {undoOnNavigation, useUndo} from '../../../../../src/ui/context/UndoContext';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {defaultAccountId} from '../../../../../src/data/database/defaultAccount';
import {defaultIncomeCategoryId} from '../../../../../src/data/database/defaultIncomeCategory';
import {getIncomeById, getIncomesByMonth} from '../../../../../src/data/services/incomeService';
import {useIncomeForm} from '../../../../../src/features/money/hooks/useIncomeForm';
import * as navigationUtils from '../../../../../src/platform/navigationUtils';
import * as services from '../../../../harness/services';
import {seedIncomeCategory} from '../../../../harness/incomeCategories';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderHookInApp} from '../../../../harness/render';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {periodFor} from '../../../../../src/domain/period';
import {createRule, getRuleById, getRules, payOccurrence} from '../../../../../src/data/services/recurringService';
import {database} from '../../../../../src/data/database/database';
import * as dates from '../../../../../src/domain/dates';
import {setStoredMonthStartDay} from '../../../../../src/pro/monthStart';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

let userId = '';
let primary = '';

beforeEach(async () => {
  jest.spyOn(navigationUtils, 'goBack').mockReturnValue(true);
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Asha', '');
  primary = defaultIncomeCategoryId(userId);
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  // A restored Pro backup: a second income category Free does not list.
  await seedIncomeCategory(userId, 'freelance', {name: 'Freelance', sortOrder: 20});
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.restoreAllMocks();
});

const ids = (categories: ReadonlyArray<{id: string}>) => categories.map(c => c.id);

it('without Pro lists the one category and puts new money in on it', async () => {
  const {result} = await renderHookInApp(() => useIncomeForm(undefined, '2026-11'));
  await waitFor(() => expect(result.current.categoryId).toBe(primary));
  expect(ids(result.current.categories)).toEqual([primary]);
  await act(() => result.current.setAmount('500'));
  await act(() => result.current.save());
  expect((await getIncomesByMonth(userId, periodFor('2026-11'))).map(i => [i.amount, i.categoryId])).toEqual([
    [500, primary],
  ]);
});

it('with Pro lists every active income category', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const {result} = await renderHookInApp(() => useIncomeForm(undefined, '2026-11'));
  await waitFor(() => expect(result.current.categoryId).toBe(primary));
  expect(ids(result.current.categories)).toEqual([primary, 'freelance']);
});

it('without Pro, editing an entry on a category Free does not list keeps it there (L6)', async () => {
  const id = await services.createIncome(userId, {
    categoryId: 'freelance',
    amount: 1000,
    date: '2026-11-05',
    note: 'logo',
  });
  const editing = await getIncomeById(id);
  if (!editing) {
    throw new Error('the seeded income is missing');
  }
  const {result} = await renderHookInApp(() => useIncomeForm(editing));
  expect(ids(result.current.categories)).toEqual([primary]);
  expect(result.current.categoryId).toBe('freelance');
  await act(() => result.current.setAmount('1200'));
  await act(() => result.current.save());
  expect(await getIncomeById(id)).toMatchObject({amount: 1200, categoryId: 'freelance', note: 'logo'});
});

/**
 * M7 (audit 2026-11-29): the money-in form guarded Save with render state, which two taps in one
 * frame both read as "not saving". With Repeat on that made two rules. The guard is now a ref.
 */
describe('two quick taps on Save', () => {
  const doubleTap = async (form: {current: ReturnType<typeof useIncomeForm>}) => {
    const {save} = form.current;
    await act(async () => {
      await Promise.all([save(), save()]);
    });
  };

  it('make one money-in entry', async () => {
    const {result} = await renderHookInApp(() => useIncomeForm(undefined, '2026-11'));
    await waitFor(() => expect(result.current.categoryId).toBe(primary));
    await act(() => result.current.setAmount('500'));
    await doubleTap(result);
    expect(await getIncomesByMonth(userId, periodFor('2026-11'))).toHaveLength(1);
  });

  it('with Repeat on, make one rule and one entry', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    const {result} = await renderHookInApp(() => useIncomeForm());
    await waitFor(() => expect(result.current.categoryId).toBe(primary));
    await act(() => result.current.setAmount('500'));
    await act(() => result.current.repeat.setChoice('monthly'));
    expect(result.current.isValid).toBe(true);
    await doubleTap(result);
    expect(await getRules(userId)).toHaveLength(1);
    expect(await database.get('incomes').query().fetchCount()).toBe(1);
  });
});

/**
 * Audit 2026-11-29 (low): where a new money-in's date starts follows the
 * user's months. With months from the 20th, on 5 Nov 2026 the month on screen
 * is "2026-10" (20 Oct – 19 Nov): today is in it, so the picker starts on
 * today, not on 1 Oct (outside the month). A past month starts on its first
 * day, 20 Sep for "2026-09".
 */
describe('with months starting on the 20th', () => {
  beforeEach(async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    setStoredMonthStartDay(20);
    jest.spyOn(dates, 'getISODateTime').mockReturnValue('2026-11-05T10:00:00');
  });
  afterEach(() => setStoredMonthStartDay(1));

  it("the month it is now starts on today, though today's calendar month is the next one", async () => {
    const {result} = await renderHookInApp(() => useIncomeForm(undefined, '2026-10'));
    expect(result.current.pickerDate).toBe('2026-11-05T10:00:00');
  });

  it('a past month starts on its first day, the 20th', async () => {
    const {result} = await renderHookInApp(() => useIncomeForm(undefined, '2026-09'));
    expect(result.current.pickerDate).toBe('2026-09-20T09:00:00');
  });
});

/**
 * R5, owner ruling D-N: one money in is a single entry, so Delete asks nothing; it waits behind
 * the app's undo strip, named, and is written once the user moves on. Undo keeps it.
 */
describe('Delete', () => {
  const seeded = async () => {
    const id = await services.createIncome(userId, {
      categoryId: primary,
      amount: 1000,
      date: '2026-11-05',
      note: 'logo',
    });
    const editing = await getIncomeById(id);
    if (!editing) {
      throw new Error('the seeded income is missing');
    }
    const view = await renderHookInApp(() => ({form: useIncomeForm(editing), undo: useUndo()}));
    return {id, ...view};
  };

  it('asks nothing, goes back, hides the entry and writes the delete when the user moves on', async () => {
    const {id, result} = await seeded();
    await act(() => result.current.form.remove());
    expect(result.current.undo.showing).toBe(true);
    expect(result.current.undo.hidden.has(id)).toBe(true);
    expect(navigationUtils.goBack).toHaveBeenCalledTimes(1);
    expect(await getIncomeById(id)).not.toBeNull();
    await act(() => undoOnNavigation('money')); // goBack() lands
    await act(() => undoOnNavigation('home')); // the next screen
    await waitFor(async () => expect(await getIncomeById(id)).toBeNull());
  });

  // Audit 2026-12-24, B165: with no note the strip is named by the category, archived or not.
  it('B165: an entry with no note on an archived category is still named in the strip', async () => {
    setMockTranslations({'transaction.deleted': "Deleted '{{title}}' {{amount}}"});
    await act(async () => setEntitlement({state: 'subscribed'}));
    await seedIncomeCategory(userId, 'bonus', {name: 'Bonus', sortOrder: 30, active: false});
    await store.dispatch(fetchCategories());
    const id = await services.createIncome(userId, {categoryId: 'bonus', amount: 500, date: '2026-11-05', note: ''});
    const editing = await getIncomeById(id);
    if (!editing) {
      throw new Error('the seeded income is missing');
    }
    const {result} = await renderHookInApp(() => ({form: useIncomeForm(editing), undo: useUndo()}));
    await act(() => result.current.form.remove());
    expect(screen.getByText("Deleted 'Bonus' ₹500")).toBeTruthy();
    setMockTranslations({});
  });

  it('Undo keeps the entry', async () => {
    const {id, result} = await seeded();
    await act(() => result.current.form.remove());
    await fireEvent.press(screen.getByRole('button', {name: 'transaction.undoDeleting'}));
    expect(result.current.undo.hidden.has(id)).toBe(false);
    await act(() => undoOnNavigation('money'));
    await act(() => undoOnNavigation('home'));
    expect(await getIncomeById(id)).not.toBeNull();
  });

  // Ruling A11 (F138): the entry a Paid made takes the Paid back, but only once the delete is written.
  it('deleting the entry a Paid made puts the occurrence back once written, and an Undo changes nothing', async () => {
    const today = dates.todayIsoDay();
    const ruleId = await createRule(
      userId,
      {
        target: 'income',
        title: 'Rent in',
        categoryId: primary,
        accountId: defaultAccountId(userId),
        toAccountId: null,
        amount: 500,
        cadence: 'yearly',
        interval: 1,
        startDate: dates.shiftIsoDay(today, 20),
        endDate: null,
        remindDaysBefore: null,
      },
      today,
    );
    const paid = await payOccurrence(ruleId, 0, today, '10:00:00');
    const editing = await getIncomeById(paid.entryId);
    if (!editing) {
      throw new Error('the paid income is missing');
    }
    const {result} = await renderHookInApp(() => ({form: useIncomeForm(editing), undo: useUndo()}));
    await act(() => result.current.form.remove());
    await fireEvent.press(screen.getByRole('button', {name: 'transaction.undoDeleting'}));
    expect(await getRuleById(ruleId)).toMatchObject({nextIndex: 1});
    await act(() => result.current.form.remove());
    expect(await getRuleById(ruleId)).toMatchObject({nextIndex: 1}); // not yet written
    await act(() => undoOnNavigation('money'));
    await act(() => undoOnNavigation('home'));
    await waitFor(async () => expect(await getIncomeById(paid.entryId)).toBeNull());
    expect(await getRuleById(ruleId)).toMatchObject({nextIndex: 0, nextRun: dates.shiftIsoDay(today, 20)});
  });
});

// Device pass 2026-12-06 (iOS free 25): Money in opens with the amount focused; closing the pad on the
// untouched field showed "Amount must be at least 0.01." (the twin of Add spent's fix).
it('closing the pad on an untouched amount shows no error; a typed amount that is too small still does', async () => {
  const {result} = await renderHookInApp(() => useIncomeForm(undefined, '2026-11'));
  await act(() => result.current.onAmountBlur());
  expect(result.current.amountErrors).toEqual([]);
  await act(() => result.current.setAmount('0'));
  await act(() => result.current.onAmountBlur());
  expect(result.current.amountErrors.length).toBeGreaterThan(0);
});
