/**
 * The tab-bar labels (design audit 2026-12, NEW-6): the `micro` step (11,
 * medium) through PrimaryText, up from a raw 10 pt Text, and still one line
 * that grows at most 1.5x and shrinks to fit (M30). The real HomeStack with
 * every screen blank.
 */
import React from 'react';
import {NavigationContainer} from '@react-navigation/native';
import {StyleSheet} from 'react-native';
import {screen} from '@testing-library/react-native';
import {HomeStack} from '../../../src/navigation/HomeStack';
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
jest.mock('../../../src/features/pro/screens/WhatsNewScreen', () => ({WhatsNewScreen: () => null}));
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

const TABS = ['tabs.home', 'tabs.reports', 'tabs.categories'] as const;

it.each(TABS)('the %s label is micro (11 / 14, medium) on one line, capped at 1.5x', async label => {
  await renderWithTheme(
    <NavigationContainer>
      <HomeStack />
    </NavigationContainer>,
  );
  // The tab bar draws each icon twice (active and inactive, cross-faded): both are checked.
  const texts = screen.getAllByText(label);
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) {
    expect(StyleSheet.flatten(text.props['style'])).toMatchObject({
      fontSize: 11,
      lineHeight: 14,
      fontFamily: 'GoogleSansCode-Medium',
      textAlign: 'center',
    });
    expect(text.props['numberOfLines']).toBe(1);
    expect(text.props['maxFontSizeMultiplier']).toBe(1.5);
    expect(text.props['adjustsFontSizeToFit']).toBe(true);
  }
  // Still named for a screen reader by the tab, not by the drawn label.
  expect(screen.getByRole('button', {name: label})).toBeTruthy();
});
