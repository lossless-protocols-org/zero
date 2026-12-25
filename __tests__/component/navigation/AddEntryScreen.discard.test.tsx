/**
 * F143 (A-083), owner ruling A4: the real Add spent and Edit spent screens
 * under a real native stack. Back from a changed form asks "Discard
 * changes?"; an untouched one (an edit included, once its record is read)
 * leaves at once; Add leaves with no question; the Spent / Money in switch
 * replaces the screen, so a changed form asks first there too.
 * Real store, services and LokiJS database.
 */
import React from 'react';
import {Text} from 'react-native';
import {NavigationContainer, createNavigationContainerRef} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {store} from '../../../src/store/store';
import {resetSession} from '../../../src/store/rootReducer';
import {fetchUserData} from '../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../src/store/slices/categoryDataSlice';
import {AddIncomeScreen, AddTransactionsScreen} from '../../../src/navigation/AddEntryScreen';
import {UpdateTransactionScreen} from '../../../src/features/spending/screens/UpdateTransactionScreen';
import {goBack, setNavigationRef} from '../../../src/platform/navigationUtils';
import {getISODateTime} from '../../../src/domain/dates';
import * as expenseService from '../../../src/data/services/expenseService';
import type {HomeStackParamList} from '../../../src/navigation/types';
import * as services from '../../harness/services';
import {renderInApp} from '../../harness/render';

jest.mock('react-i18next', () => require('../../harness/mocks/reactI18next'));

const Stack = createNativeStackNavigator<HomeStackParamList>();
const ref = createNavigationContainerRef<HomeStackParamList>();
const Home = () => <Text>home screen</Text>;

let userId = '';
let expenseId = '';
beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await services.createCategory('Tiffin', userId, 'pizza', '#111111', 'expense');
  await services.createCategory('Pay', userId, 'wallet', '#222222', 'income');
  const [tiffin] = await services.getAllCategoriesByUserId(userId, 'expense');
  if (!tiffin) {
    throw new Error('no category seeded');
  }
  expenseId = await services.createExpense(userId, 'Lunch', 120, '', tiffin.id, getISODateTime());
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
});
afterEach(() => jest.restoreAllMocks());

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

const open = async (go: () => void) => {
  await renderInApp(
    <NavigationContainer ref={ref} onReady={() => setNavigationRef(ref)}>
      <Stack.Navigator>
        <Stack.Screen name="SettingsScreen" component={Home} />
        <Stack.Screen name="AddTransactionsScreen" component={AddTransactionsScreen} />
        <Stack.Screen name="AddIncomeScreen" component={AddIncomeScreen} />
        <Stack.Screen name="UpdateTransactionScreen" component={UpdateTransactionScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => go());
  await settle();
  await settle();
};
const route = () => ref.getCurrentRoute()?.name;
const back = () =>
  act(async () => {
    goBack();
  });
const typeAmount = (value: string) => fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), value);

it('asks before Back drops a typed amount, and leaves on Discard', async () => {
  await open(() => ref.navigate('AddTransactionsScreen'));
  await typeAmount('130');
  await back();
  expect(screen.getByText('dialog.discardChanges')).toBeTruthy();
  expect(route()).toBe('AddTransactionsScreen');
  await fireEvent.press(screen.getByRole('button', {name: 'dialog.discard'}));
  expect(route()).toBe('SettingsScreen');
});

it('leaves an untouched Add spent with no question, after its first category lookup has run', async () => {
  await open(() => ref.navigate('AddTransactionsScreen'));
  await act(() => new Promise<void>(resolve => setTimeout(resolve, 500))); // past the 400 ms title-history pause
  await back();
  expect(route()).toBe('SettingsScreen');
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
});

it('leaves an untouched Edit spent with no question once the entry is read', async () => {
  await open(() => ref.navigate('UpdateTransactionScreen', {expenseId}));
  expect(await screen.findByDisplayValue('120')).toBeTruthy();
  await back();
  expect(route()).toBe('SettingsScreen');
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
});

it('leaves with no question after Add saved the entry', async () => {
  await open(() => ref.navigate('AddTransactionsScreen'));
  await typeAmount('130');
  await fireEvent.press(screen.getByText('Tiffin'));
  await fireEvent.press(screen.getByRole('button', {name: 'transaction.addAmount'}));
  await settle();
  expect(route()).toBe('SettingsScreen');
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
});

const toMoneyIn = () => fireEvent.press(screen.getByText('money.received'));

it('the Money in switch keeps a typed amount on the same screen, and Back still asks', async () => {
  await open(() => ref.navigate('AddTransactionsScreen'));
  await typeAmount('130');
  await toMoneyIn();
  await settle();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(route()).toBe('AddTransactionsScreen');
  expect(screen.getByLabelText('transaction.amountLabel').props['value']).toBe('130');
  await back();
  expect(screen.getByText('dialog.discardChanges')).toBeTruthy();
  expect(route()).toBe('AddTransactionsScreen');
});

it('switching modes with nothing typed is not a change: Back leaves at once', async () => {
  await open(() => ref.navigate('AddTransactionsScreen'));
  await toMoneyIn();
  await settle();
  await fireEvent.press(screen.getByText('transaction.kindSpent'));
  await settle();
  await back();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(route()).toBe('SettingsScreen');
});

it('an amount typed, carried over and cleared again is not a change', async () => {
  await open(() => ref.navigate('AddTransactionsScreen'));
  await typeAmount('130');
  await toMoneyIn();
  await settle();
  await typeAmount('');
  await back();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(route()).toBe('SettingsScreen');
});

it('money/add opens the same screen in Money in mode', async () => {
  await open(() => ref.navigate('AddIncomeScreen', {}));
  expect(screen.getByRole('header', {name: 'money.addTitle'})).toBeTruthy();
  await fireEvent.press(screen.getByText('transaction.kindSpent'));
  expect(route()).toBe('AddIncomeScreen');
  expect(screen.getByRole('header', {name: 'transaction.addTitle'})).toBeTruthy();
});

it('still asks on Back after a save that failed', async () => {
  jest.spyOn(expenseService, 'createExpense').mockRejectedValueOnce(new Error('disk full'));
  await open(() => ref.navigate('AddTransactionsScreen'));
  await typeAmount('130');
  await fireEvent.press(screen.getByText('Tiffin'));
  await fireEvent.press(screen.getByRole('button', {name: 'transaction.addAmount'}));
  await fireEvent.press(await screen.findByRole('button', {name: 'common.ok'}, {timeout: 2000}));
  expect(route()).toBe('AddTransactionsScreen');
  await back();
  expect(await screen.findByText('dialog.discardChanges', {}, {timeout: 2000})).toBeTruthy();
  expect(route()).toBe('AddTransactionsScreen');
});
