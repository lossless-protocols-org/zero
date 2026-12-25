/**
 * E-16 (device pass 2026-12-13, Android 4 of 4): a first start after the
 * update that was killed before What's new was dismissed lost it for good,
 * because it was recorded as seen before it was on screen. It is recorded
 * when the screen leaves the stack (Done, "See zero Pro", Back, a swipe), so
 * a start that ends any other way shows it again next time. The real
 * HomeStack and the real What's new screen; every other screen is blank.
 */
import React from 'react';
import {NavigationContainer, createNavigationContainerRef} from '@react-navigation/native';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {HomeStack} from '../../../src/navigation/HomeStack';
import type {HomeStackParamList} from '../../../src/navigation/types';
import {setNavigationRef} from '../../../src/platform/navigationUtils';
import {whatsNewSeenPreference} from '../../../src/platform/proNotices';
import {renderWithTheme} from '../../harness/render';

jest.mock('react-i18next', () => require('../../harness/mocks/reactI18next'));
jest.mock('../../../src/pro/entitlementStore', () => require('../../harness/mocks/entitlement').entitlementStoreMock());
jest.mock('../../../src/navigation/ProAnnouncements', () => ({ProAnnouncements: () => null}));
jest.mock('../../../src/navigation/proLinks', () => ({
  ...jest.requireActual('../../../src/navigation/proLinks'),
  isProRoute: (name?: string) => name === 'FakeProScreen',
}));
jest.mock('../../../src/navigation/ProStack', () => {
  const {Text: T} = require('react-native');
  return {PRO_SCREENS: [{name: 'FakeProScreen', component: () => <T>a Pro screen</T>}]};
});
// Every real screen is blank here: this suite is about which routes exist.
jest.mock('../../../src/features/spending/screens/HomeScreen', () => ({HomeScreen: () => null}));
jest.mock('../../../src/features/reports/screens/ReportsScreen', () => ({ReportsScreen: () => null}));
jest.mock('../../../src/features/money/screens/MoneyScreen', () => ({MoneyScreen: () => null}));
jest.mock('../../../src/features/categories/screens/CategoryScreen', () => ({CategoryScreen: () => null}));
jest.mock('../../../src/features/settings/screens/SettingsScreen', () => ({SettingsScreen: () => null}));
jest.mock('../../../src/features/settings/screens/DiagnosticsScreen', () => ({DiagnosticsScreen: () => null}));
jest.mock('../../../src/features/widgets/screens/QuickAddScreen', () => ({QuickAddScreen: () => null}));
jest.mock('../../../src/features/spending/screens/UpdateTransactionScreen', () => ({
  UpdateTransactionScreen: () => null,
}));
jest.mock('../../../src/features/spending/screens/RefundScreen', () => ({RefundScreen: () => null}));
jest.mock('../../../src/navigation/AddEntryScreen', () => ({
  AddTransactionsScreen: () => null,
  AddIncomeScreen: () => null,
}));
jest.mock('../../../src/features/money/screens/UpdateIncomeScreen', () => ({UpdateIncomeScreen: () => null}));
jest.mock('../../../src/features/categories/screens/AddCategoryScreen', () => ({AddCategoryScreen: () => null}));
jest.mock('../../../src/features/categories/screens/UpdateCategoryScreen', () => ({UpdateCategoryScreen: () => null}));
jest.mock('../../../src/features/money/screens/AddDebtorScreen', () => ({AddDebtorScreen: () => null}));
jest.mock('../../../src/features/money/screens/IndividualDebtsScreen', () => ({IndividualDebtsScreen: () => null}));
jest.mock('../../../src/features/money/screens/AddDebtsScreen', () => ({AddDebtsScreen: () => null}));
jest.mock('../../../src/features/money/screens/UpdateDebtScreen', () => ({UpdateDebtScreen: () => null}));
jest.mock('../../../src/features/spending/screens/EverydayTransactionScreen', () => ({
  EverydayTransactionScreen: () => null,
}));
jest.mock('../../../src/features/spending/screens/CategoryTransactionScreen', () => ({
  CategoryTransactionScreen: () => null,
}));
jest.mock('../../../src/features/money/screens/UpdateDebtorScreen', () => ({UpdateDebtorScreen: () => null}));

const navigation = createNavigationContainerRef<HomeStackParamList>();

const mountOnWhatsNew = async () => {
  setNavigationRef(navigation);
  const view = await renderWithTheme(
    <NavigationContainer ref={navigation}>
      <HomeStack />
    </NavigationContainer>,
  );
  await act(async () => navigation.navigate('WhatsNewScreen'));
  expect(navigation.getCurrentRoute()?.name).toBe('WhatsNewScreen');
  return view;
};

beforeEach(() => {
  whatsNewSeenPreference.set(false);
  jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

it('on screen is not yet seen: a start that ends there (killed) shows it again', async () => {
  const view = await mountOnWhatsNew();
  expect(whatsNewSeenPreference.get()).toBe(false);
  await view.unmount();
  expect(whatsNewSeenPreference.get()).toBe(false);
});

it('Done records it as seen', async () => {
  await mountOnWhatsNew();
  await fireEvent.press(screen.getByRole('button', {name: 'pro.whatsNewDone'}));
  expect(navigation.getCurrentRoute()?.name).not.toBe('WhatsNewScreen');
  expect(whatsNewSeenPreference.get()).toBe(true);
});

it('"See zero Pro" records it as seen', async () => {
  await mountOnWhatsNew();
  await fireEvent.press(screen.getByRole('button', {name: 'pro.whatsNewSee'}));
  expect(whatsNewSeenPreference.get()).toBe(true);
});

it('Back (hardware back or the swipe, both a pop of the route) records it as seen', async () => {
  await mountOnWhatsNew();
  await act(async () => navigation.goBack());
  expect(navigation.getCurrentRoute()?.name).not.toBe('WhatsNewScreen');
  expect(whatsNewSeenPreference.get()).toBe(true);
});
