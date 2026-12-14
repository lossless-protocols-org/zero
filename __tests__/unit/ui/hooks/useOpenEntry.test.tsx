/**
 * Opening an entry (P9): with Pro, an entry a rule made asks "this one or the
 * rule?", and a stray backdrop tap opens just the entry; without Pro, or for
 * an entry entered by hand, or whose rule is gone, the entry opens at once.
 *
 * F11 (design audit 2026-12): the two answers are options of a choice with
 * its own Cancel; Cancel and a dismiss (backdrop, back) open nothing.
 */
import {act} from '@testing-library/react-native';
import {useOpenEntry} from '../../../../src/ui/hooks/useOpenEntry';
import {navigate} from '../../../../src/platform/navigationUtils';
import {answerNextDialog, dialogsSaid, dialogsShown, resetDialogs} from '../../../harness/mocks/dialogs';
import {resetEntitlement, setEntitlement} from '../../../harness/mocks/entitlement';
import {seedAccounts} from '../../../harness/accountsSeed';
import {seedRule} from '../../../harness/recurringSeed';
import {renderHookInApp} from '../../../harness/render';
import * as services from '../../../harness/services';
import {database} from '../../../../src/data/database/database';
import {materialiseDue} from '../../../../src/data/services/recurringService';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../src/ui/context/DialogContext', () =>
  require('../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../src/pro/entitlementStore', () =>
  require('../../../harness/mocks/entitlement').entitlementStoreMock(),
);

let rule = '';
beforeEach(async () => {
  rule = await seedRule(await seedAccounts());
  resetDialogs();
  jest.mocked(navigate).mockClear();
});
afterEach(async () => {
  await act(async () => resetEntitlement());
});

it('without Pro, a made entry opens like any other, and shows no mark', async () => {
  const {result} = await renderHookInApp(() => useOpenEntry());
  expect(result.current.showsRepeat).toBe(false);
  await act(() => result.current.openExpense({id: 'e1', recurringId: rule}));
  expect(dialogsSaid()).toEqual([]);
  expect(navigate).toHaveBeenCalledWith('UpdateTransactionScreen', {expenseId: 'e1'});
});

it('with Pro: asks, and the answer decides; "no" is just this one', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const {result} = await renderHookInApp(() => useOpenEntry());
  answerNextDialog('rule');
  await act(() => result.current.openIncome({id: 'i1', recurringId: rule}));
  // The rule's form opens with the entry, which then follows the edit (REC-1).
  expect(navigate).toHaveBeenLastCalledWith('RuleFormScreen', {ruleId: rule, fromEntryId: 'i1'});
  answerNextDialog('entry');
  await act(() => result.current.openIncome({id: 'i1', recurringId: rule}));
  expect(navigate).toHaveBeenLastCalledWith('UpdateIncomeScreen', {incomeId: 'i1'});
  expect(dialogsSaid()).toEqual(['info: recurring.editWhich', 'info: recurring.editWhich']);
});

it('with Pro: the two answers are options, with Cancel as its own button (F11)', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const {result} = await renderHookInApp(() => useOpenEntry());
  answerNextDialog('cancel');
  await act(() => result.current.openIncome({id: 'i1', recurringId: rule}));
  expect(dialogsShown()[0]?.options?.map(option => option.label)).toEqual(['recurring.editThis', 'recurring.editRule']);
  expect(dialogsShown()[0]?.cancelLabel).toBe('common.cancel');
  expect(navigate).not.toHaveBeenCalled();
});

it('with Pro: a dismiss (backdrop, back) opens nothing (X1)', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const {result} = await renderHookInApp(() => useOpenEntry());
  answerNextDialog('dismissed');
  await act(() => result.current.openIncome({id: 'i1', recurringId: rule}));
  expect(dialogsSaid()).toEqual(['info: recurring.editWhich']);
  expect(navigate).not.toHaveBeenCalled();
});

it('with Pro: an entry entered by hand, or whose rule is gone, opens at once', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const {result} = await renderHookInApp(() => useOpenEntry());
  await act(() => result.current.openExpense({id: 'e1', recurringId: null}));
  await act(() => result.current.openExpense({id: 'e2', recurringId: 'gone'}));
  expect(dialogsSaid()).toEqual([]);
  expect(navigate).toHaveBeenLastCalledWith('UpdateTransactionScreen', {expenseId: 'e2'});
});

// F136: a list that knows only the id (an account's screen) reads the entry's rule first.
it('with Pro, by id: reads the rule of the entry; one that is gone opens at once', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const seed = await seedAccounts();
  const made = await seedRule(seed);
  const ids = await createExpensesFor(seed, made);
  const {result} = await renderHookInApp(() => useOpenEntry());
  answerNextDialog('rule');
  await act(() => result.current.openExpenseById(ids.made));
  expect(navigate).toHaveBeenLastCalledWith('RuleFormScreen', {ruleId: made, fromEntryId: ids.made});
  await act(() => result.current.openExpenseById(ids.byHand));
  expect(navigate).toHaveBeenLastCalledWith('UpdateTransactionScreen', {expenseId: ids.byHand});
  await act(() => result.current.openIncomeById('gone'));
  expect(navigate).toHaveBeenLastCalledWith('UpdateIncomeScreen', {incomeId: 'gone'});
  expect(dialogsSaid()).toEqual(['info: recurring.editWhich']);
});

/** The expense the rule made on its first day, and one entered by hand, on the seed's bank. */
const createExpensesFor = async (seed: Awaited<ReturnType<typeof seedAccounts>>, ruleId: string) => {
  await materialiseDue(seed.userId, '2026-11-01');
  const rows = (await database.get('expenses').query().unsafeFetchRaw()) as Array<{
    id: string;
    recurring_id: string | null;
  }>; // the expenses table's own columns
  const made = rows.find(row => row.recurring_id === ruleId)?.id ?? 'none';
  const byHand = await services.createExpense(seed.userId, 'Tea', 20, '', seed.snacks, '2026-11-02T08:00:00', {
    accountId: seed.bank,
  });
  return {made, byHand};
};
