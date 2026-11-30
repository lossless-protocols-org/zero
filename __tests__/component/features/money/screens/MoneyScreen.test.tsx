/**
 * The Money tab (Pro; board a-money): Held today with its two parts (thesis
 * S5) and the day each priced account was last counted (S7), the way into
 * Net worth, then every held account flat under the owner's headings, each
 * heading with its subtotal; rows add up to the heading, headings to Held.
 * Cards and loans are owed and not here. Swipe right edits, left deletes
 * (asks first; an account any entry names is closed instead). Real LokiJS
 * database.
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import en from '../../../../../src/i18n/locales/en.json';
import {MoneyScreen} from '../../../../../src/features/money/screens/MoneyScreen';
import {createAccount, getAccountById} from '../../../../../src/data/services/accountService';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import {createTransfer} from '../../../../../src/data/services/transferService';
import * as netWorthService from '../../../../../src/data/services/netWorthService';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {formatDate} from '../../../../../src/domain/dates';
import type {IsoDay} from '../../../../../src/domain/types';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
// The swipe itself needs the gesture runtime; its two actions are what is checked, through the row's own actions.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {createElement} = require('react');
  const {View} = require('react-native');
  return {
    SwipeableRow: (props: {children: unknown; menuTitle?: string; onEdit?: () => void; onDelete?: () => void}) =>
      createElement(
        View,
        {
          testID: `swipe-${props.menuTitle ?? ''}`,
          onAccessibilityAction: (event: {nativeEvent: {actionName: string}}) =>
            event.nativeEvent.actionName === 'edit' ? props.onEdit?.() : props.onDelete?.(),
        },
        props.children,
      ),
  };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

/** The app's own English for the accounts words, so the board's sentences are what is checked. */
const ACCOUNTS_ENGLISH = Object.fromEntries(
  Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text]),
);

let seed: AccountsSeed;
const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0, bank 5,000, card owing 1,500, fund 9,000
  jest.mocked(navigate).mockClear();
  resetDialogs();
  setEntitlement({state: 'lifetime'});
  setMockTranslations(ACCOUNTS_ENGLISH);
});
afterEach(() => {
  setEntitlement();
  setMockTranslations({});
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async () => {
  await renderInApp(<MoneyScreen />);
  await settle();
  await settle();
};

it('lists every held account under its heading, adding up to Held, and nothing owed', async () => {
  await show();
  const held = screen.getByTestId('money-held');
  // Cash 0 + HDFC 5,000 + Index fund 9,000.
  expect(within(held).getByText('₹14,000')).toBeTruthy();
  expect(within(held).getByText('Nothing here is below zero.')).toBeTruthy();
  expect(within(held).getByText('Index fund: never checked.')).toBeTruthy();
  expect(within(screen.getByTestId('heading-Bank')).getAllByText('₹5,000')).toHaveLength(2);
  expect(within(screen.getByTestId('heading-Funds')).getAllByText('₹9,000')).toHaveLength(2);
  expect(screen.getByText('HDFC')).toBeTruthy();
  expect(screen.queryByText('Amex')).toBeNull();
  expect(screen.getAllByText('Never checked').length).toBe(3);
  // Net worth: 14,000 held less 1,500 owed on the card.
  expect(within(screen.getByTestId('net-worth-line')).getByText('₹12,500')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('net-worth-line'));
  expect(navigate).toHaveBeenLastCalledWith('NetWorthScreen');
  await fireEvent.press(screen.getByTestId(`account-${seed.bank}`));
  expect(navigate).toHaveBeenLastCalledWith('AccountScreen', {accountId: seed.bank});
});

it('says both parts when something held is below zero, and when a priced account was counted', async () => {
  await createAccount(seed.userId, {
    name: 'Overdraft',
    type: 'bank',
    openingBalance: -700,
    openingDate: null,
    icon: 'landmark',
    color: '',
  });
  await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9200, date: today, note: ''});
  await show();
  const held = screen.getByTestId('money-held');
  expect(within(held).getByText('Above zero ₹14,200 · below zero −₹700')).toBeTruthy();
  expect(within(held).getByText(/^Index fund: value as checked /)).toBeTruthy();
  expect(screen.getByText(/^Checked .* · no entries since$/)).toBeTruthy();
  expect(within(screen.getByTestId('heading-Bank')).getByText('₹4,300')).toBeTruthy();
});

it('the plus adds a held account', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText('Add account'));
  expect(navigate).toHaveBeenLastCalledWith('AccountFormScreen', {side: 'held'});
});

it('swipe left deletes an account nothing names, and closes one that entries name', async () => {
  const spare = await createAccount(seed.userId, {
    name: 'Spare',
    type: 'bank',
    openingBalance: 0,
    openingDate: null,
    icon: 'landmark',
    color: '',
  });
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.fund,
    amount: 100,
    date: today,
    note: '',
  });
  await show();
  const row = (name: string) => screen.getByTestId(`swipe-${name}`);
  await fireEvent(row('Spare'), 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
  await settle();
  expect(await getAccountById(spare)).toBeNull();
  await fireEvent(row('HDFC'), 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
  await settle();
  expect(dialogsSaid().at(-1)).toMatch(/^warning: An account that any entry names cannot be deleted/);
  expect((await getAccountById(seed.bank))?.active).toBe(false);
  await fireEvent(row('Index fund'), 'accessibilityAction', {nativeEvent: {actionName: 'edit'}});
  expect(navigate).toHaveBeenLastCalledWith('AccountFormScreen', {accountId: seed.fund});
});

it('a failed read shows the data-error banner, not a blank tab (audit 2026-11-29)', async () => {
  const read = jest.spyOn(netWorthService, 'getNetWorth').mockRejectedValue(new Error('disk'));
  try {
    await show();
    expect(screen.getByText('dataError.banner')).toBeTruthy();
  } finally {
    read.mockRestore();
  }
});
