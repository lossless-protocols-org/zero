/**
 * D-09 (owner walk 2026-12-12, the one fault): a category picked on Spent
 * was gone after a look at Money in and back. A category belongs to its own
 * side and does not cross, but each side keeps the one picked on it.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {AddTransactionsScreen} from '../../../src/navigation/AddEntryScreen';
import {store} from '../../../src/store/store';
import {fetchCategories} from '../../../src/store/slices/categoryDataSlice';
import * as services from '../../harness/services';
import {seedAccounts} from '../../harness/accountsSeed';
import {renderInApp} from '../../harness/render';
import {resetEntitlement, setEntitlement} from '../../harness/mocks/entitlement';

jest.mock('react-i18next', () => require('../../harness/mocks/reactI18next'));
jest.mock('../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../src/pro/entitlementStore', () => require('../../harness/mocks/entitlement').entitlementStoreMock());
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../harness/mocks/focusEffect'),
  useNavigation: () => ({replace: jest.fn(), navigate: jest.fn()}),
  useRoute: () => ({params: {}}),
  usePreventRemove: jest.fn(),
}));

beforeEach(async () => {
  resetEntitlement();
  const {userId} = await seedAccounts();
  await services.createCategory('Pay', userId, 'wallet', '#222222', 'income');
  await services.createCategory('Bonus', userId, 'gift', '#333333', 'income');
  // Shown under their default names' keys (the i18n mock returns the key).
  await services.createCategory('Food', userId, 'utensils', '#111111', 'expense');
  await services.createCategory('Rent', userId, 'home', '#444444', 'expense');
  await store.dispatch(fetchCategories());
});

const RENT = 'defaultCategories.rent';
const FOOD = 'defaultCategories.food';
const chip = (name: string) => screen.getByRole('button', {name});
const isSelected = (name: string): unknown => chip(name).props['accessibilityState']?.selected;

it('D-09 a category picked on Spent is still picked after Money in and back', async () => {
  await renderInApp(<AddTransactionsScreen />);
  await fireEvent.press(chip(RENT));
  expect(isSelected(RENT)).toBe(true);
  await fireEvent.press(screen.getByText('money.received'));
  expect(screen.queryByRole('button', {name: RENT})).toBeNull();
  await fireEvent.press(screen.getByText('transaction.kindSpent'));
  expect(isSelected(RENT)).toBe(true);
  expect(isSelected(FOOD)).toBe(false);
});

it('D-09 a category picked on Money in is still picked after Spent and back', async () => {
  // More than one income category is listed only with Pro.
  setEntitlement({state: 'subscribed'});
  await renderInApp(<AddTransactionsScreen />);
  await fireEvent.press(screen.getByText('money.received'));
  await fireEvent.press(chip('Bonus'));
  expect(isSelected('Bonus')).toBe(true);
  await fireEvent.press(screen.getByText('transaction.kindSpent'));
  await fireEvent.press(screen.getByText('money.received'));
  expect(isSelected('Bonus')).toBe(true);
  expect(isSelected('Pay')).toBe(false);
});

it('D-09 nothing picked stays nothing picked on Spent', async () => {
  await renderInApp(<AddTransactionsScreen />);
  await fireEvent.press(screen.getByText('money.received'));
  await fireEvent.press(screen.getByText('transaction.kindSpent'));
  expect(isSelected(RENT)).toBe(false);
  expect(isSelected(FOOD)).toBe(false);
});
