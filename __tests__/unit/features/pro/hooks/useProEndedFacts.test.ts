/** What the "zero Pro has ended" notice may say for this user (launch item A-06): read from the rows, each fact alone. */
import {waitFor} from '@testing-library/react-native';
import {readProEndedFacts, useProEndedFacts} from '../../../../../src/features/pro/hooks/useProEndedFacts';
import {countKeptProDataByKind} from '../../../../../src/data/services/proDataService';
import {getAccounts} from '../../../../../src/data/services/accountService';
import {getRules} from '../../../../../src/data/services/recurringService';
import {getErrorLog, clearErrorLog} from '../../../../../src/platform/errorLog';
import * as userIdSlice from '../../../../../src/store/slices/userIdSlice';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('../../../../../src/data/services/proDataService', () => ({countKeptProDataByKind: jest.fn()}));
jest.mock('../../../../../src/data/services/accountService', () => ({getAccounts: jest.fn()}));
jest.mock('../../../../../src/data/services/recurringService', () => ({getRules: jest.fn()}));

const kept = jest.mocked(countKeptProDataByKind);
const accounts = jest.mocked(getAccounts);
const rules = jest.mocked(getRules);

// Cast: a test double with only the field the hook reads.
const account = (type: string) => ({type}) as unknown as Awaited<ReturnType<typeof getAccounts>>[number];
const rule = (target: string, status: string, nextRun: string | null = '2026-12-20') =>
  // Cast: a test double with only the fields the hook reads.
  ({target, status, nextRun}) as unknown as Awaited<ReturnType<typeof getRules>>[number];

beforeEach(() => {
  kept.mockResolvedValue([]);
  accounts.mockResolvedValue([]);
  rules.mockResolvedValue([]);
});

it('with nothing made in Pro, every fact is off', async () => {
  expect(await readProEndedFacts('u1')).toEqual({
    recurring: 0,
    billsLeftBudget: false,
    hiddenAccounts: 0,
    owedLeftDebts: false,
    incomeFolded: false,
  });
});

it('counts the recurring entries and the hidden accounts as "Pro data kept" counts them', async () => {
  kept.mockResolvedValue([
    {kind: 'recurring', count: 3},
    {kind: 'accounts', count: 2},
    {kind: 'transfers', count: 9},
  ]);
  const facts = await readProEndedFacts('u1');
  expect(facts.recurring).toBe(3);
  expect(facts.hiddenAccounts).toBe(2);
});

it('bills leave the budget only when an expense rule is still running', async () => {
  rules.mockResolvedValue([rule('income', 'active'), rule('transfer', 'active')]);
  expect((await readProEndedFacts('u1')).billsLeftBudget).toBe(false);
  rules.mockResolvedValue([rule('expense', 'paused'), rule('expense', 'ended', null)]);
  expect((await readProEndedFacts('u1')).billsLeftBudget).toBe(false);
  rules.mockResolvedValue([rule('expense', 'active')]);
  expect((await readProEndedFacts('u1')).billsLeftBudget).toBe(true);
});

it('what is owed leaves Debts only when there is a card or a loan', async () => {
  accounts.mockResolvedValue([account('cash'), account('bank')]);
  expect((await readProEndedFacts('u1')).owedLeftDebts).toBe(false);
  accounts.mockResolvedValue([account('cash'), account('card')]);
  expect((await readProEndedFacts('u1')).owedLeftDebts).toBe(true);
  accounts.mockResolvedValue([account('loan')]);
  expect((await readProEndedFacts('u1')).owedLeftDebts).toBe(true);
});

it('money in is under one category only when the user made income categories', async () => {
  kept.mockResolvedValue([{kind: 'incomeCategories', count: 1}]);
  expect((await readProEndedFacts('u1')).incomeFolded).toBe(true);
});

describe('the hook the notice reads', () => {
  beforeEach(() => {
    jest.spyOn(userIdSlice, 'selectUserId').mockReturnValue('u1');
  });
  afterEach(() => jest.restoreAllMocks());

  it('gives the facts of the signed-in user once read', async () => {
    kept.mockResolvedValue([{kind: 'recurring', count: 2}]);
    const {result} = await renderHookInApp(() => useProEndedFacts());
    await waitFor(() => expect(result.current.recurring).toBe(2));
    expect(rules).toHaveBeenCalledWith('u1');
  });

  it('a read that fails says nothing specific, and is logged', async () => {
    clearErrorLog();
    kept.mockRejectedValue(new Error('read failed'));
    const {result} = await renderHookInApp(() => useProEndedFacts());
    await waitFor(() => expect(getErrorLog().some(entry => entry.message.includes('read failed'))).toBe(true));
    expect(result.current.recurring).toBe(0);
  });
});
