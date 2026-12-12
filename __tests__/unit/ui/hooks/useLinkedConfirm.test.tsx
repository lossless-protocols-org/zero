/**
 * NEW-1, owner ruling D-M: a let-go settlement row and the expense or money
 * in written with it move together, so before an edit or delete of either the
 * app asks once, naming the other row. An entry with no pair asks what it
 * always asked (a delete) or nothing (an edit). Covers the hook and every
 * form that edits or deletes either row: the person screen's delete, the debt
 * edit (also Pro AccountScreen's), the expense edit, the money-in edit and
 * delete. The spending list's swipe delete has an undo window and no confirm.
 * Real English, real store, services and LokiJS database; dialogs recorded.
 */
import {act} from '@testing-library/react-native';
import i18next from 'i18next';
import en from '../../../../src/i18n/locales/en.json';
import {store} from '../../../../src/store/store';
import {resetSession} from '../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../src/store/slices/categoryDataSlice';
import {defaultIncomeCategoryId} from '../../../../src/data/database/defaultIncomeCategory';
import {settlePerson} from '../../../../src/data/services/settleService';
import {getAllDebtsByUserIdAndDebtorId, getDebtById} from '../../../../src/data/services/debtService';
import {getExpenseById} from '../../../../src/data/services/expenseService';
import {getIncomeById} from '../../../../src/data/services/incomeService';
import {database} from '../../../../src/data/database/database';
import type {Expense} from '../../../../src/data/database/models/Expense';
import type {Income} from '../../../../src/data/database/models/Income';
import {SETTLEMENT_DESCRIPTION} from '../../../../src/i18n/displayNames';
import {useLinkedConfirm} from '../../../../src/ui/hooks/useLinkedConfirm';
import {useDebtForm} from '../../../../src/features/money/hooks/useDebtForm';
import {useIncomeForm} from '../../../../src/features/money/hooks/useIncomeForm';
import {useExpenseForm} from '../../../../src/features/spending/hooks/useExpenseForm';
import {
  useIndividualDebts,
  type IndividualDebtsScreenRouteProp,
} from '../../../../src/features/money/screens/IndividualDebtsScreen/useIndividualDebts';
import * as services from '../../../harness/services';
import {renderHookInApp} from '../../../harness/render';
import {answerNextDialog, dialogsShown, resetDialogs} from '../../../harness/mocks/dialogs';

const mockI18n = i18next.createInstance();
jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: mockI18n.t.bind(mockI18n), i18n: mockI18n}),
  // The app's i18n module (reached through the forms) registers it at import.
  initReactI18next: {type: '3rdParty', init: () => undefined},
}));
jest.mock('../../../../src/ui/context/DialogContext', () =>
  require('../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `₹${n}`}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../harness/mocks/focusEffect'),
}));

const WHEN = '2026-11-21T10:00:00';
const ALSO_DELETES_EXPENSE =
  'This also deletes “Anindita” ₹2000. The two were written together when a debt was let go, so they go together.';

let userId = '';
let friend = '';
let gifts = '';

beforeAll(async () => {
  await mockI18n.init({lng: 'en', resources: {en: {translation: en}}, interpolation: {escapeValue: false}});
});

beforeEach(async () => {
  resetDialogs();
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Asha', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  gifts = await services.createCategory('Gifts', userId, 'gift', '#111111', 'expense');
  friend = await services.createDebtor('Anindita', userId, 'user', 'Friends', '#222222');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
});

const letGo = (amount: number, categoryId: string) =>
  settlePerson(userId, {
    debtorId: friend,
    amount,
    date: WHEN,
    way: 'letGo',
    categoryId,
    accountId: null,
    description: SETTLEMENT_DESCRIPTION,
    title: 'Anindita',
  });

/** They owe 5,000; 2,000 of it let go: the settlement row and its expense. */
const letGoExpense = async () => {
  await services.createDebt(userId, 5000, 'Trip', friend, '2026-11-10T10:00:00', 'Lend');
  await letGo(2000, gifts);
  const settlement = (await getAllDebtsByUserIdAndDebtorId(userId, friend)).find(
    d => d.description === SETTLEMENT_DESCRIPTION,
  );
  const [expense] = await database.get<Expense>('expenses').query().fetch();
  return {debtId: settlement?.id ?? '', expenseId: expense?.id ?? ''};
};

/** You owe 4,000 and they let 1,500 go: the settlement row and its money in. */
const letGoIncome = async () => {
  await services.createDebt(userId, 4000, 'Loan', friend, '2026-11-10T10:00:00', 'Borrow');
  await letGo(1500, defaultIncomeCategoryId(userId));
  const settlement = (await getAllDebtsByUserIdAndDebtorId(userId, friend)).find(
    d => d.description === SETTLEMENT_DESCRIPTION,
  );
  const [income] = await database.get<Income>('incomes').query().fetch();
  return {debtId: settlement?.id ?? '', incomeId: income?.id ?? ''};
};

const expenseCount = () => database.get<Expense>('expenses').query().fetchCount();

describe('the hook', () => {
  it('names the linked row and answers the user', async () => {
    const {debtId, expenseId} = await letGoExpense();
    const {result} = await renderHookInApp(() => useLinkedConfirm());
    await expect(result.current({kind: 'debt', id: debtId}, 'delete')).resolves.toBe('confirmed');
    answerNextDialog(false);
    await expect(result.current({kind: 'expense', id: expenseId}, 'edit')).resolves.toBe('cancelled');
    expect(dialogsShown()).toEqual([
      {type: 'warning', tone: 'danger', message: ALSO_DELETES_EXPENSE, okLabel: 'Delete both'},
      {
        type: 'warning',
        message:
          'This also changes “Settled up” ₹2000 to the same amount, date and account. The two were written together when a debt was let go.',
        okLabel: 'Change both',
      },
    ]);
  });

  it('asks nothing for an entry with no pair', async () => {
    const lunch = await services.createExpense(userId, 'Lunch', 300, '', gifts, WHEN);
    const {result} = await renderHookInApp(() => useLinkedConfirm());
    await expect(result.current({kind: 'expense', id: lunch}, 'delete')).resolves.toBe('unlinked');
    expect(dialogsShown()).toEqual([]);
  });
});

describe('the person screen delete', () => {
  const route = (): IndividualDebtsScreenRouteProp =>
    // The hook reads only params.debtorId; key and name are navigation's own.
    ({
      key: 'IndividualDebtsScreen-1',
      name: 'IndividualDebtsScreen',
      params: {debtorId: friend},
    }) as IndividualDebtsScreenRouteProp;

  it('a let-go row asks once, naming its expense; yes deletes both', async () => {
    const {debtId} = await letGoExpense();
    const {result} = await renderHookInApp(() => useIndividualDebts(route()));
    await act(() => result.current.handleDeleteDebt(debtId));
    expect(dialogsShown().map(d => d.message)).toEqual([ALSO_DELETES_EXPENSE]);
    expect(await getDebtById(debtId)).toBeNull();
    expect(await expenseCount()).toBe(0);
  });

  it('no keeps both', async () => {
    const {debtId} = await letGoExpense();
    const {result} = await renderHookInApp(() => useIndividualDebts(route()));
    answerNextDialog(false);
    await act(() => result.current.handleDeleteDebt(debtId));
    expect((await getDebtById(debtId))?.amount).toBe(2000);
    expect(await expenseCount()).toBe(1);
  });

  it('any other debt asks what it always asked', async () => {
    const lent = await services.createDebt(userId, 900, 'Cab', friend, WHEN, 'Lend');
    const {result} = await renderHookInApp(() => useIndividualDebts(route()));
    await act(() => result.current.handleDeleteDebt(lent));
    expect(dialogsShown().map(d => d.okLabel)).toEqual(['Delete']);
  });
});

it('the debt edit names the expense it moves; no saves nothing', async () => {
  const {debtId} = await letGoExpense();
  const editing = await getDebtById(debtId);
  if (editing === null) {
    throw new Error('no settlement row');
  }
  const {result} = await renderHookInApp(() => useDebtForm(friend, editing));
  await act(() => result.current.setDebtAmount('1500'));
  answerNextDialog(false);
  await act(() => result.current.save());
  expect(dialogsShown().map(d => d.okLabel)).toEqual(['Change both']);
  expect((await getDebtById(debtId))?.amount).toBe(2000);
  await act(() => result.current.save());
  expect((await getDebtById(debtId))?.amount).toBe(1500);
});

it('the debt edit of the description alone moves nothing and asks nothing', async () => {
  const {debtId} = await letGoExpense();
  const editing = await getDebtById(debtId);
  if (editing === null) {
    throw new Error('no settlement row');
  }
  const {result} = await renderHookInApp(() => useDebtForm(friend, editing));
  await act(() => result.current.setDebtName('Settled at the station'));
  await act(() => result.current.save());
  expect(dialogsShown()).toEqual([]);
  expect((await getDebtById(debtId))?.description).toBe('Settled at the station');
});

it('the expense edit names the settlement row it moves', async () => {
  const {debtId, expenseId} = await letGoExpense();
  const editing = await getExpenseById(expenseId);
  if (editing === null) {
    throw new Error('no expense');
  }
  const {result} = await renderHookInApp(() => useExpenseForm(editing));
  await act(() => result.current.setExpenseAmount('1200'));
  await act(() => result.current.save());
  expect(dialogsShown().map(d => d.message)).toEqual([
    'This also changes “Settled up” ₹2000 to the same amount, date and account. The two were written together when a debt was let go.',
  ]);
  expect((await getDebtById(debtId))?.amount).toBe(1200);
});

describe('the money-in form', () => {
  it('delete names the settlement row; yes deletes both', async () => {
    const {debtId, incomeId} = await letGoIncome();
    const editing = await getIncomeById(incomeId);
    if (editing === null) {
      throw new Error('no money in');
    }
    const {result} = await renderHookInApp(() => useIncomeForm(editing));
    await act(() => result.current.remove());
    expect(dialogsShown()).toEqual([
      {
        type: 'warning',
        tone: 'danger',
        message:
          'This also deletes “Settled up” ₹1500. The two were written together when a debt was let go, so they go together.',
        okLabel: 'Delete both',
      },
    ]);
    expect(await getIncomeById(incomeId)).toBeNull();
    expect(await getDebtById(debtId)).toBeNull();
  });

  it('an edit of the amount names the settlement row; no saves nothing', async () => {
    const {debtId, incomeId} = await letGoIncome();
    const editing = await getIncomeById(incomeId);
    if (editing === null) {
      throw new Error('no money in');
    }
    const {result} = await renderHookInApp(() => useIncomeForm(editing));
    await act(() => result.current.setAmount('1000'));
    answerNextDialog(false);
    await act(() => result.current.save());
    expect(dialogsShown().map(d => d.okLabel)).toEqual(['Change both']);
    expect((await getIncomeById(incomeId))?.amount).toBe(1500);
    expect((await getDebtById(debtId))?.amount).toBe(1500);
  });
});

it('a linked expense edit of the title alone moves nothing and asks nothing', async () => {
  const {expenseId} = await letGoExpense();
  const expense = await getExpenseById(expenseId);
  if (expense === null) {
    throw new Error('no expense');
  }
  const {result} = await renderHookInApp(() => useExpenseForm(expense));
  await act(() => result.current.setExpenseTitle('Anindita, trip'));
  await act(() => result.current.save());
  expect(dialogsShown()).toEqual([]);
  expect((await getExpenseById(expenseId))?.title).toBe('Anindita, trip');
});

it('a linked money-in edit of the note alone moves nothing and asks nothing', async () => {
  const {incomeId} = await letGoIncome();
  const income = await getIncomeById(incomeId);
  if (income === null) {
    throw new Error('no money in');
  }
  const {result} = await renderHookInApp(() => useIncomeForm(income));
  await act(() => result.current.setNote('Anindita, loan'));
  await act(() => result.current.save());
  expect(dialogsShown()).toEqual([]);
  expect((await getIncomeById(incomeId))?.note).toBe('Anindita, loan');
});
