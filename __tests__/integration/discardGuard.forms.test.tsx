/**
 * F143 (A-083), owner ruling A4: forms that read their record or defaults
 * after they open (rule, account, move, settle, check, refund) take their
 * opening values once read, so an untouched one leaves at once, and a
 * changed one asks "Discard changes?". The real screens under a real native
 * stack; real store, services and LokiJS database.
 */
import React from 'react';
import {Text} from 'react-native';
import {NavigationContainer, createNavigationContainerRef} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {RuleFormScreen} from '../../src/features/recurring/screens/RuleFormScreen';
import {AccountFormScreen} from '../../src/features/accounts/screens/AccountFormScreen';
import {TransferScreen} from '../../src/features/accounts/screens/TransferScreen';
import {ReconcileScreen} from '../../src/features/accounts/screens/ReconcileScreen';
import {SettleScreen} from '../../src/features/money/screens/SettleScreen';
import {RefundScreen} from '../../src/features/spending/screens/RefundScreen';
import {AddIncomeScreen} from '../../src/navigation/AddEntryScreen';
import {UpdateIncomeScreen} from '../../src/features/money/screens/UpdateIncomeScreen';
import {AddDebtorScreen} from '../../src/features/money/screens/AddDebtorScreen';
import {UpdateDebtorScreen} from '../../src/features/money/screens/UpdateDebtorScreen';
import {AddDebtsScreen} from '../../src/features/money/screens/AddDebtsScreen';
import {UpdateDebtScreen} from '../../src/features/money/screens/UpdateDebtScreen';
import {AddCategoryScreen} from '../../src/features/categories/screens/AddCategoryScreen';
import {UpdateCategoryScreen} from '../../src/features/categories/screens/UpdateCategoryScreen';
import {createIncome} from '../../src/data/services/incomeService';
import {createTransfer} from '../../src/data/services/transferService';
import {createCheckpoint} from '../../src/data/services/checkpointService';
import {createRefund} from '../../src/data/services/refundService';
import {store} from '../../src/store/store';
import {fetchCategories} from '../../src/store/slices/categoryDataSlice';
import {goBack, setNavigationRef} from '../../src/platform/navigationUtils';
import * as producers from '../../src/pro/producers';
import * as reminders from '../../src/pro/reminders';
import type {HomeStackParamList} from '../../src/navigation/types';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import {seedRule} from '../harness/recurringSeed';
import * as services from '../harness/services';
import {renderInApp} from '../harness/render';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('../../src/pro/entitlementStore', () => require('../harness/mocks/entitlement').entitlementStoreMock());

const Stack = createNativeStackNavigator<HomeStackParamList>();
const ref = createNavigationContainerRef<HomeStackParamList>();
const Home = () => <Text>home screen</Text>;

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  jest.spyOn(producers, 'rerunProducers').mockResolvedValue(undefined);
  jest.spyOn(reminders, 'reminderPermission').mockResolvedValue('granted');
});
afterEach(() => jest.restoreAllMocks());

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

const open = async (go: () => void) => {
  await renderInApp(
    <NavigationContainer ref={ref} onReady={() => setNavigationRef(ref)}>
      <Stack.Navigator>
        <Stack.Screen name="SettingsScreen" component={Home} />
        <Stack.Screen name="RuleFormScreen" component={RuleFormScreen} />
        <Stack.Screen name="AccountFormScreen" component={AccountFormScreen} />
        <Stack.Screen name="TransferScreen" component={TransferScreen} />
        <Stack.Screen name="ReconcileScreen" component={ReconcileScreen} />
        <Stack.Screen name="SettleScreen" component={SettleScreen} />
        <Stack.Screen name="RefundScreen" component={RefundScreen} />
        <Stack.Screen name="AddIncomeScreen" component={AddIncomeScreen} />
        <Stack.Screen name="UpdateIncomeScreen" component={UpdateIncomeScreen} />
        <Stack.Screen name="AddDebtorScreen" component={AddDebtorScreen} />
        <Stack.Screen name="UpdateDebtorScreen" component={UpdateDebtorScreen} />
        <Stack.Screen name="AddDebtsScreen" component={AddDebtsScreen} />
        <Stack.Screen name="UpdateDebtScreen" component={UpdateDebtScreen} />
        <Stack.Screen name="AddCategoryScreen" component={AddCategoryScreen} />
        <Stack.Screen name="UpdateCategoryScreen" component={UpdateCategoryScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => go());
  for (let i = 0; i < 5; i++) {
    await settle(); // the record, its accounts and any prefill arrive over a few turns
  }
};
const route = () => ref.getCurrentRoute()?.name;
const back = () =>
  act(async () => {
    goBack();
  });

type Opener = (s: AccountsSeed) => Promise<() => void>;
const incomeCategory = async (s: AccountsSeed) => {
  const id = await services.createCategory('Pay', s.userId, 'wallet', '#225522', 'income');
  await store.dispatch(fetchCategories());
  return id;
};
const person = async (s: AccountsSeed) => {
  const debtorId = await services.createDebtor('Anindita', s.userId, 'user', 'Friends', '#222222');
  const debtId = await services.createDebt(s.userId, 1000, 'lent', debtorId, '2026-11-04T10:00:00', 'Lend', {
    accountId: s.bank,
  });
  return {debtorId, debtId};
};
const untouched: Array<[string, Opener]> = [
  ['a new rule', async () => () => ref.navigate('RuleFormScreen')],
  [
    'an edited rule',
    async s => {
      const ruleId = await seedRule(s, {title: 'Gym'});
      return () => ref.navigate('RuleFormScreen', {ruleId});
    },
  ],
  ['a new account', async () => () => ref.navigate('AccountFormScreen')],
  ['an edited account', async s => () => ref.navigate('AccountFormScreen', {accountId: s.bank})],
  ['a new move', async () => () => ref.navigate('TransferScreen')],
  ['a new check', async s => () => ref.navigate('ReconcileScreen', {accountId: s.bank})],
  [
    'a settle',
    async s => {
      const debtorId = await services.createDebtor('Anindita', s.userId, 'user', 'Friends', '#222222');
      await services.createDebt(s.userId, 1000, 'lent', debtorId, '2026-11-04T10:00:00', 'Lend', {accountId: s.bank});
      return () => ref.navigate('SettleScreen', {debtorId});
    },
  ],
  [
    'an edited move',
    async s => {
      const transferId = await createTransfer(s.userId, {
        fromAccountId: s.bank,
        toAccountId: s.cash,
        amount: 500,
        date: '2026-11-04',
        note: 'ATM',
      });
      return () => ref.navigate('TransferScreen', {transferId});
    },
  ],
  [
    'an edited check',
    async s => {
      const checkpointId = await createCheckpoint(s.userId, {
        accountId: s.bank,
        balance: 4800,
        date: '2026-11-04',
        gap: -200,
        kind: 'adjustment',
        note: '',
      });
      return () => ref.navigate('ReconcileScreen', {accountId: s.bank, checkpointId});
    },
  ],
  [
    'an edited refund',
    async s => {
      const expenseId = await services.createExpense(s.userId, 'Shoes', 900, '', s.snacks, '2026-11-04T10:00:00');
      const refundId = await createRefund(expenseId, {amount: 100, date: '2026-11-05T10:00:00', note: ''});
      return () => ref.navigate('RefundScreen', {expenseId, refundId});
    },
  ],
  [
    'a new money in, its first category chosen for it',
    async s => {
      await incomeCategory(s);
      return () => ref.navigate('AddIncomeScreen', {});
    },
  ],
  [
    'an edited money in',
    async s => {
      const categoryId = await incomeCategory(s);
      const incomeId = await createIncome(s.userId, {categoryId, amount: 8000, date: '2026-11-04', note: 'Salary'});
      return () => ref.navigate('UpdateIncomeScreen', {incomeId});
    },
  ],
  ['a new category', async () => () => ref.navigate('AddCategoryScreen', undefined)],
  ['an edited category', async s => () => ref.navigate('UpdateCategoryScreen', {categoryId: s.snacks})],
  ['a new person', async () => () => ref.navigate('AddDebtorScreen')],
  [
    'an edited person',
    async s => {
      const {debtorId} = await person(s);
      return () => ref.navigate('UpdateDebtorScreen', {debtorId});
    },
  ],
  [
    'a new debt',
    async s => {
      const {debtorId} = await person(s);
      return () => ref.navigate('AddDebtsScreen', {debtorId});
    },
  ],
  [
    'an edited debt',
    async s => {
      const {debtId} = await person(s);
      return () => ref.navigate('UpdateDebtScreen', {debtId});
    },
  ],
  [
    'a new refund, prefilled with what is still refundable',
    async s => {
      const expenseId = await services.createExpense(s.userId, 'Shoes', 900, '', s.snacks, '2026-11-04T10:00:00');
      return () => ref.navigate('RefundScreen', {expenseId});
    },
  ],
];

it.each(untouched)('leaves %s, untouched, with no question', async (_name, opener) => {
  const go = await opener(seed);
  await open(go);
  expect(route()).not.toBe('SettingsScreen');
  expect(JSON.stringify(screen.toJSON())).toContain('"type":"TextInput"'); // the form itself is drawn, not a gate
  await back();
  expect(screen.queryByText('dialog.discardChanges')).toBeNull();
  expect(route()).toBe('SettingsScreen');
});

it('asks before Back drops a change to an edited rule', async () => {
  const ruleId = await seedRule(seed, {title: 'Gym'});
  await open(() => ref.navigate('RuleFormScreen', {ruleId}));
  await fireEvent.changeText(screen.getByDisplayValue('Gym'), 'Gym and pool');
  await back();
  expect(screen.getByText('dialog.discardChanges')).toBeTruthy();
  expect(route()).toBe('RuleFormScreen');
});

/**
 * Phase 4 review: on a cold start the income categories land after the form's first render, and
 * the form then picks the first one for the user. That pick was read as a change, so Back on an
 * untouched form asked "Discard changes?". The opening values are taken once the category is set.
 */
describe('a new money in whose categories arrive after it opens', () => {
  const openCold = async () => {
    await incomeCategory(seed);
    // The store as on a cold start: no categories read yet.
    store.dispatch(fetchCategories.pending('cold', undefined));
    store.dispatch(fetchCategories.fulfilled({expense: [], income: []}, 'cold', undefined));
    await open(() => ref.navigate('AddIncomeScreen', {}));
    await act(async () => {
      await store.dispatch(fetchCategories());
    });
    await settle();
  };

  it('leaves at once when nothing was touched', async () => {
    await openCold();
    await back();
    expect(screen.queryByText('dialog.discardChanges')).toBeNull();
    expect(route()).toBe('SettingsScreen');
  });

  it('still asks once an amount was typed', async () => {
    await openCold();
    await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '500');
    await back();
    expect(screen.getByText('dialog.discardChanges')).toBeTruthy();
    expect(route()).toBe('AddIncomeScreen');
  });
});
