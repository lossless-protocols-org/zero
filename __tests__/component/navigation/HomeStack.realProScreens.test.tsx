/**
 * Law L8 on the real registry (audit 2026-11-29: "L8 loops one made-up
 * screen"). Every screen PRO_SCREENS registers, by its real route name, is
 * absent from a free user's navigator and cannot be opened, and exists and
 * opens with Pro. The real HomeStack, ProStack and proLinks; only the screens'
 * bodies are stubs, so the suite is about which routes exist.
 */
import React from 'react';
import {Text} from 'react-native';
import {NavigationContainer, createNavigationContainerRef} from '@react-navigation/native';
import {act, screen} from '@testing-library/react-native';
import {HomeStack} from '../../../src/navigation/HomeStack';
import {PRO_SCREENS} from '../../../src/navigation/ProStack';
import {PRO_ROUTES} from '../../../src/navigation/proLinks';
import {resetEntitlement, setEntitlement} from '../../harness/mocks/entitlement';
import {renderWithTheme} from '../../harness/render';

jest.mock('react-i18next', () => require('../../harness/mocks/reactI18next'));
jest.mock('../../../src/pro/entitlementStore', () => require('../../harness/mocks/entitlement').entitlementStoreMock());
jest.mock('../../../src/navigation/ProAnnouncements', () => ({ProAnnouncements: () => null}));
// The real Pro screens' modules, each a stub that says its name.
jest.mock('../../../src/features/accounts/screens/AccountsScreen', () => ({
  AccountsScreen: () => require('react').createElement(require('react-native').Text, null, 'AccountsScreen (stub)'),
}));
jest.mock('../../../src/features/accounts/screens/AccountScreen', () => ({
  AccountScreen: () => require('react').createElement(require('react-native').Text, null, 'AccountScreen (stub)'),
}));
jest.mock('../../../src/features/accounts/screens/AccountFormScreen', () => ({
  AccountFormScreen: () =>
    require('react').createElement(require('react-native').Text, null, 'AccountFormScreen (stub)'),
}));
jest.mock('../../../src/features/accounts/screens/GroupFormScreen', () => ({
  GroupFormScreen: () => require('react').createElement(require('react-native').Text, null, 'GroupFormScreen (stub)'),
}));
jest.mock('../../../src/features/accounts/screens/TransferScreen', () => ({
  TransferScreen: () => require('react').createElement(require('react-native').Text, null, 'TransferScreen (stub)'),
}));
jest.mock('../../../src/features/accounts/screens/ReconcileScreen', () => ({
  ReconcileScreen: () => require('react').createElement(require('react-native').Text, null, 'ReconcileScreen (stub)'),
}));
jest.mock('../../../src/features/accounts/screens/NetWorthScreen', () => ({
  NetWorthScreen: () => require('react').createElement(require('react-native').Text, null, 'NetWorthScreen (stub)'),
}));
jest.mock('../../../src/features/recurring/screens/RecurringScreen', () => ({
  RecurringScreen: () => require('react').createElement(require('react-native').Text, null, 'RecurringScreen (stub)'),
}));
jest.mock('../../../src/features/recurring/screens/RuleFormScreen', () => ({
  RuleFormScreen: () => require('react').createElement(require('react-native').Text, null, 'RuleFormScreen (stub)'),
}));
jest.mock('../../../src/features/recurring/screens/ConfirmRecurringScreen', () => ({
  ConfirmRecurringScreen: () =>
    require('react').createElement(require('react-native').Text, null, 'ConfirmRecurringScreen (stub)'),
}));
jest.mock('../../../src/features/backup/screens/AutoBackupScreen', () => ({
  AutoBackupScreen: () => require('react').createElement(require('react-native').Text, null, 'AutoBackupScreen (stub)'),
}));
jest.mock('../../../src/features/backup/screens/BackupPassphraseScreen', () => ({
  BackupPassphraseScreen: () =>
    require('react').createElement(require('react-native').Text, null, 'BackupPassphraseScreen (stub)'),
}));
jest.mock('../../../src/features/reports/pro/RangeReportScreen', () => ({
  RangeReportScreen: () =>
    require('react').createElement(require('react-native').Text, null, 'RangeReportScreen (stub)'),
}));
jest.mock('../../../src/features/reports/pro/TrendsScreen', () => ({
  TrendsScreen: () => require('react').createElement(require('react-native').Text, null, 'TrendsScreen (stub)'),
}));
// Every free screen is blank here: this suite is about which routes exist.
jest.mock('../../../src/features/spending/screens/HomeScreen', () => ({HomeScreen: () => null}));
jest.mock('../../../src/features/reports/screens/ReportsScreen', () => ({ReportsScreen: () => null}));
jest.mock('../../../src/features/money/screens/MoneyScreen', () => ({MoneyScreen: () => null}));
jest.mock('../../../src/features/categories/screens/CategoryScreen', () => ({CategoryScreen: () => null}));
jest.mock('../../../src/features/settings/screens/SettingsScreen', () => ({SettingsScreen: () => null}));
jest.mock('../../../src/features/settings/screens/DiagnosticsScreen', () => ({DiagnosticsScreen: () => null}));
jest.mock('../../../src/features/pro/screens/WhatsNewScreen', () => ({WhatsNewScreen: () => null}));
jest.mock('../../../src/features/spending/screens/AddTransactionsScreen', () => ({AddTransactionsScreen: () => null}));
jest.mock('../../../src/features/widgets/screens/QuickAddScreen', () => ({QuickAddScreen: () => null}));
jest.mock('../../../src/features/spending/screens/UpdateTransactionScreen', () => ({
  UpdateTransactionScreen: () => null,
}));
jest.mock('../../../src/features/spending/screens/RefundScreen', () => ({RefundScreen: () => null}));
jest.mock('../../../src/features/money/screens/AddIncomeScreen', () => ({AddIncomeScreen: () => null}));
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
jest.mock('../../../src/features/money/screens/DebtsScreen', () => ({DebtsScreen: () => null}));
jest.mock('../../../src/features/money/screens/SettleScreen', () => ({SettleScreen: () => null}));

const navigation = createNavigationContainerRef<Record<string, undefined>>();

const mount = async () => {
  await renderWithTheme(
    <NavigationContainer ref={navigation}>
      <HomeStack />
      <Text>mounted</Text>
    </NavigationContainer>,
  );
};
const routeNames = (): string[] => navigation.getRootState()?.routeNames ?? [];
const current = (): string | undefined => navigation.getCurrentRoute()?.name;
const names = PRO_SCREENS.map(proScreen => proScreen.name);

afterEach(async () => {
  await act(async () => resetEntitlement());
});

it('the registry is the real one: 14 screens, the same names as PRO_ROUTES', () => {
  expect(names).toHaveLength(14);
  expect([...names].sort()).toEqual([...PRO_ROUTES].sort());
});

it.each(names)('without Pro, %s is not in the navigator and cannot be opened', async name => {
  await mount();
  expect(routeNames()).not.toContain(name);
  const complaint = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await act(async () => navigation.navigate(name));
  expect(String(complaint.mock.calls[0]?.[0])).toContain('was not handled');
  complaint.mockRestore();
  expect(current()).toBe('HomeScreen');
  expect(screen.queryByText(`${name} (stub)`)).toBeNull();
});

it.each(names)('with Pro, %s exists and opens', async name => {
  await act(async () => setEntitlement({state: 'lifetime'}));
  await mount();
  expect(routeNames()).toContain(name);
  await act(async () => navigation.navigate(name));
  expect(current()).toBe(name);
  expect(screen.getByText(`${name} (stub)`)).toBeTruthy();
});
