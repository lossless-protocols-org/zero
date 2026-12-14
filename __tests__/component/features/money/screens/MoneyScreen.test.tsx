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
import {StyleSheet, type ViewStyle} from 'react-native';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import en from '../../../../../src/i18n/locales/en.json';
import {MoneyScreen} from '../../../../../src/features/money/screens/MoneyScreen';
import {createAccount, getAccountById} from '../../../../../src/data/services/accountService';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import {createTransfer} from '../../../../../src/data/services/transferService';
import * as netWorthService from '../../../../../src/data/services/netWorthService';
import {createDebt} from '../../../../../src/data/services/debtService';
import * as services from '../../../../harness/services';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {formatDate} from '../../../../../src/domain/dates';
import {sideOfType} from '../../../../../src/domain/accounts';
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
let mockLargeText = false;
jest.mock('../../../../../src/ui/hooks/useLargeText', () => ({useLargeText: () => mockLargeText}));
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
  setEntitlement({state: 'subscribed'});
  setMockTranslations({...ACCOUNTS_ENGLISH, 'common.fieldValue': en.common.fieldValue});
});
afterEach(() => {
  mockLargeText = false;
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
  // P5-MO1: the S5 parts and the S7 line stay, as the SummaryFigure's one companion (D19).
  expect(within(held).getByText('Nothing here is below zero. Index fund: never checked.')).toBeTruthy();
  expect(within(screen.getByTestId('heading-bank')).getAllByText('₹5,000')).toHaveLength(2);
  expect(within(screen.getByTestId('heading-funds')).getAllByText('₹9,000')).toHaveLength(2);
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
  expect(
    within(held).getByText(/^Above zero ₹14,200 · below zero −\u2060₹700 Index fund: value as checked /),
  ).toBeTruthy();
  expect(screen.getByText(/^Checked .* · none since$/)).toBeTruthy();
  // NEW-5 (thesis S5): a heading whose rows have both signs shows both parts, as on Debts, not only the net 4,300.
  const bank = within(screen.getByTestId('heading-bank'));
  expect(bank.getByText('Above zero ₹5,000 · below zero −\u2060₹700')).toBeTruthy();
  expect(bank.queryByText('₹4,300')).toBeNull();
});

// F122, ruling A7: an opening balance is not a check, so the row says what the account's own screen says.
it('says the same check status for an account with only an opening balance as its own screen', async () => {
  const savings = await createAccount(seed.userId, {
    name: 'Savings',
    type: 'bank',
    openingBalance: 2000,
    openingDate: today,
    icon: 'landmark',
    color: '',
  });
  const gold = await createAccount(seed.userId, {
    name: 'Gold',
    type: 'investment',
    openingBalance: 500,
    openingDate: today,
    icon: 'gem',
    color: '',
  });
  await show();
  const row = within(screen.getByTestId(`account-${savings}`));
  expect(row.getByText('Never checked')).toBeTruthy();
  expect(row.queryByText(/^Checked /)).toBeNull();
  expect(within(screen.getByTestId(`account-${gold}`)).getByText('Never checked')).toBeTruthy();
  expect(
    within(screen.getByTestId('money-held')).getByText(/(Gold, Index fund|Index fund, Gold): never checked\.$/),
  ).toBeTruthy();
  // A real check still says its day.
  await acceptCheckpoint(seed.userId, {accountId: savings, balance: 2100, date: today, note: ''});
  await show();
  expect(within(screen.getByTestId(`account-${savings}`)).getByText(/^Checked /)).toBeTruthy();
});

it('Edit headings under the list opens the sheet over the held headings and their accounts (M3)', async () => {
  const showSheet = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
  await show();
  await fireEvent.press(screen.getByRole('button', {name: 'debtsTab.editHeadings'}));
  expect(showSheet).toHaveBeenCalledWith(
    'edit-headings-sheet',
    expect.objectContaining({
      payload: expect.objectContaining({
        headings: expect.arrayContaining([
          {key: 'bank', label: 'Bank', rows: {accountIds: [seed.bank], debtorIds: []}},
          {key: 'funds', label: 'Funds', rows: {accountIds: [seed.fund], debtorIds: []}},
        ]),
      }),
    }),
  );
  // "New heading" opens the held add form.
  const payload = showSheet.mock.calls[0]?.[1]?.payload as {onNew?: () => void} | undefined; // the sheet's payload as asserted above
  payload?.onNew?.();
  expect(navigate).toHaveBeenLastCalledWith('AccountFormScreen', {side: 'held'});
  showSheet.mockRestore();
});

// F150 (I-066): the add button sits in the bottom-end corner, so the link sits at the start, where it is never under it.
it('keeps Edit headings clear of the add button', async () => {
  await show();
  const row = StyleSheet.flatten(screen.getByTestId('edit-headings-row').props['style']) as ViewStyle; // flatten returns the merged style object
  expect(row.justifyContent ?? 'flex-start').toBe('flex-start');
});

it('the plus adds a held account', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText('Add account'));
  expect(navigate).toHaveBeenLastCalledWith('AccountFormScreen', {side: 'held'});
});

it('with no held account, says so in the one empty state and offers to add one (P4-C7)', async () => {
  const real = netWorthService.getNetWorth;
  const read = jest.spyOn(netWorthService, 'getNetWorth').mockImplementation(async (...args) => {
    const worth = await real(...args);
    return {...worth, accounts: worth.accounts.filter(account => sideOfType(account.type) !== 'held')};
  });
  try {
    await show();
    expect(screen.getByTestId('empty-state')).toBeTruthy();
    expect(screen.getByText('money.noAccounts')).toBeTruthy();
    // The empty state's button and the corner plus both add a held account.
    const adds = screen.getAllByRole('button', {name: 'Add account'});
    expect(adds).toHaveLength(2);
    await fireEvent.press(adds[0]!); // length checked above
    expect(navigate).toHaveBeenLastCalledWith('AccountFormScreen', {side: 'held'});
  } finally {
    read.mockRestore();
  }
});

it('draws no empty state while there are accounts', async () => {
  await show();
  expect(screen.queryByTestId('empty-state')).toBeNull();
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

it('P4-C5: the way into Net worth is a row with a chevron, no card; its figure is Net worth', async () => {
  await show();
  const line = screen.getByTestId('net-worth-line');
  expect(within(line).getByText('Net worth')).toBeTruthy();
  expect(within(line).getByText('₹12,500')).toBeTruthy();
  // No card around the hero either (P4-C5): the SummaryFigure frame carries no fill.
  const flat = StyleSheet.flatten(screen.getByTestId('money-held').props['style']) as ViewStyle; // flatten returns the merged style object
  expect(flat.backgroundColor).toBeUndefined();
});

// Verify 2026-12-06 §2 (M1 / P4-C5): at a large text size the Net worth row's label is never cut
// to one line; it wraps.
it('M1: at large text the Net worth row label is not held to one line', async () => {
  mockLargeText = true;
  await show();
  const label = within(screen.getByTestId('net-worth-line')).getByText('Net worth');
  expect(label.props['numberOfLines']).not.toBe(1);
});

// Phase 7 (D-J): the owed half reads "You owe, net", the figure unchanged.
describe('P5-J2, ruling D-H: one Held/Owed bar on one scale', () => {
  it('its halves are Net worth’s Held and Owed (people on the owed side), and each opens its screen', async () => {
    const yuva = await services.createDebtor('Yuva', seed.userId, null, 'Friends', null);
    await createDebt(seed.userId, 400, '', yuva, `${today}T09:00:00`, 'Lend', {accountId: seed.bank});
    await show();
    const bar = screen.getByTestId('held-owed-bar');
    // Held: Cash 0 + HDFC 4,600 + Index fund 9,000. Owed (D-B, positive): Amex 1,500 less Yuva's 400.
    const held = within(bar).getByRole('button', {name: 'Held, ₹13,600'});
    const owed = within(bar).getByRole('button', {name: 'You owe, net, ₹1,100'});
    expect(within(screen.getByTestId('net-worth-line')).getByText('₹12,500')).toBeTruthy();
    await fireEvent.press(held);
    expect(navigate).toHaveBeenLastCalledWith('NetWorthScreen');
    await fireEvent.press(owed);
    expect(navigate).toHaveBeenLastCalledWith('TabStack', {screen: 'DebtsScreen'});
  });

  it('when people owe you more than you owe, the half reads "Owed to you, net" with a positive figure, as on Debts, and draws no half', async () => {
    const yuva = await services.createDebtor('Yuva', seed.userId, null, 'Friends', null);
    await createDebt(seed.userId, 2000, '', yuva, `${today}T09:00:00`, 'Lend', {accountId: seed.bank});
    await show();
    const bar = screen.getByTestId('held-owed-bar');
    expect(within(bar).getByRole('button', {name: 'Held, ₹12,000'})).toBeTruthy();
    // D-B: the word follows the sign, the figure is positive (Net worth = Held + Owed to you = 12,000 + 500).
    expect(within(bar).getByRole('button', {name: 'Owed to you, net, ₹500'})).toBeTruthy();
    expect(within(bar).queryByRole('button', {name: /^You owe, net, /})).toBeNull();
    const flex = (id: string) => (StyleSheet.flatten(screen.getByTestId(id).props['style']) as ViewStyle).flex; // flatten returns the merged style object
    expect(flex('held-owed-bar-held')).toBe(1);
    expect(flex('held-owed-bar-owed')).toBe(0);
  });
});
