/**
 * The "zero Pro has ended" notice names what changed for THIS user (launch item A-06): one
 * line per thing, shown when it applies and absent when it does not.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {ProEndedSheet} from '../../../../../src/features/pro/sheets/ProEndedSheet';
import {renderInApp} from '../../../../harness/render';
import {useProEndedFacts, type ProEndedFacts} from '../../../../../src/features/pro/hooks/useProEndedFacts';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import * as budgetSlice from '../../../../../src/store/slices/budgetDataSlice';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));
jest.mock('../../../../../src/features/pro/hooks/useProEndedFacts', () => ({useProEndedFacts: jest.fn()}));

const NOTHING: ProEndedFacts = {
  recurring: 0,
  billsLeftBudget: false,
  hiddenAccounts: 0,
  owedLeftDebts: false,
  incomeFolded: false,
};
const LINES = [
  /^pro\.endedRecurring/,
  'pro.endedBudget',
  /^pro\.endedAccounts/,
  'pro.endedOwed',
  'pro.endedIncomeCategories',
] as const;

const open = async (facts: Partial<ProEndedFacts>, budget = false) => {
  jest.mocked(useProEndedFacts).mockReturnValue({...NOTHING, ...facts});
  jest.spyOn(budgetSlice, 'selectCurrentBudget').mockReturnValue(
    // Only the amount is read; the rest of the row does not matter here.
    budget ? ({amount: 500} as unknown as ReturnType<typeof budgetSlice.selectCurrentBudget>) : null,
  );
  await renderInApp(<ProEndedSheet sheetId="pro-ended-sheet" />);
};

beforeEach(() => setMockTranslations({}));
afterEach(() => jest.restoreAllMocks());

it('with nothing made in Pro, says none of the lines', async () => {
  await open({}, true);
  for (const line of LINES) {
    expect(screen.queryByText(line)).toBeNull();
  }
  expect(screen.getByText('pro.endedBody')).toBeTruthy();
});

it('recurring entries: says they are no longer added and reminders are off, with the number', async () => {
  setMockTranslations({'pro.endedRecurring': 'rules {{count}}'});
  await open({recurring: 4});
  expect(await screen.findByText('rules 4')).toBeTruthy();
  expect(screen.queryByText('pro.endedBudget')).toBeNull();
});

it('bills still due: says the budget no longer sets them aside, only with a budget set', async () => {
  await open({recurring: 1, billsLeftBudget: true}, true);
  expect(await screen.findByText('pro.endedBudget')).toBeTruthy();
});

it('bills still due but no budget: nothing about the budget', async () => {
  await open({recurring: 1, billsLeftBudget: true}, false);
  await screen.findByText(/^pro\.endedRecurring/);
  expect(screen.queryByText('pro.endedBudget')).toBeNull();
});

it('accounts: says how many are hidden', async () => {
  setMockTranslations({'pro.endedAccounts': 'hidden {{count}}'});
  await open({hiddenAccounts: 2});
  expect(await screen.findByText('hidden 2')).toBeTruthy();
  expect(screen.queryByText('pro.endedOwed')).toBeNull();
});

it('a card or a loan: says what is owed on them is out of the Debts totals', async () => {
  await open({hiddenAccounts: 1, owedLeftDebts: true});
  expect(await screen.findByText('pro.endedOwed')).toBeTruthy();
});

it('income categories: says money in is under one category', async () => {
  await open({incomeFolded: true});
  expect(await screen.findByText('pro.endedIncomeCategories')).toBeTruthy();
});
