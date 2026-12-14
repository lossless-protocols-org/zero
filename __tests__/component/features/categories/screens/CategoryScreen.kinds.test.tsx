/**
 * Categories holds only the names money comes from and goes to (round three,
 * the thesis): Expense and Income, with or without Pro. Accounts have
 * balances, so their groups live on Money and Debts and this screen never
 * reads an account.
 */
import React from 'react';
import {Platform} from 'react-native';
import {act, screen} from '@testing-library/react-native';
import {CategoryScreen} from '../../../../../src/features/categories/screens/CategoryScreen';
import * as accountService from '../../../../../src/data/services/accountService';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('@shopify/flash-list', () => ({FlashList: () => null}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

beforeEach(async () => {
  await seedAccounts();
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.restoreAllMocks();
});

// F100 (manual-2026-12): iOS draws a tab as a button in a tab bar (RN gives `tab` no UIKit trait).
const TAB_ROLE = Platform.OS === 'ios' ? 'button' : 'tab';

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 20)));

it.each([
  ['without Pro', null],
  ['with Pro', 'subscribed'],
] as const)('%s: two tabs, Expense and Income, and no account is read', async (_name, state) => {
  if (state) {
    await act(async () => setEntitlement({state}));
  }
  const read = jest.spyOn(accountService, 'getAccounts');
  await renderInApp(<CategoryScreen />);
  await settle();
  expect(screen.getAllByRole(TAB_ROLE, {name: 'common.fieldValue'})).toHaveLength(2);
  expect(screen.getByText('categories.tabExpense')).toBeTruthy();
  expect(screen.getByText('categories.tabIncome')).toBeTruthy();
  expect(screen.getByLabelText('categories.addCategory')).toBeVisible();
  expect(read).not.toHaveBeenCalled();
});
