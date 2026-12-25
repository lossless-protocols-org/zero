/**
 * ONB-1: a user with no expense category (every one removed) must not meet a
 * silent Add. The form says there is none and offers to add one; the new
 * category is then chosen. Real LokiJS database, real form; navigation is the
 * one stand-in.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {ExpenseEntry} from '../../../../../src/features/spending/components/ExpenseEntry';
import {navigate} from '../../../../../src/platform/navigationUtils';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

let userId = '';

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Fia', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

it('with no category, the form says so and offers Add Category, which is then chosen', async () => {
  await renderInApp(<ExpenseEntry />);
  await settle();
  const offer = screen.getByLabelText('transaction.noCategoryYet, transaction.addCategoryButton');
  await fireEvent.press(offer);
  expect(navigate).toHaveBeenLastCalledWith('AddCategoryScreen', {});

  // The user adds "Lunch" on the category screen and comes back.
  await services.createCategory('Lunch', userId, 'utensils', '#111111', 'expense');
  await act(async () => {
    await store.dispatch(fetchCategories());
  });
  await settle();
  expect(screen.queryByLabelText('transaction.noCategoryYet, transaction.addCategoryButton')).toBeNull();
  expect(screen.getByLabelText('Lunch')).toHaveProp('accessibilityState', {selected: true});
});
