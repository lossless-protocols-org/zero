/**
 * The Debts tab (boards a-debts, a-free-debts). Free: "You owe" and "Owed to
 * you" tiles, people under their headings with subtotals, Edit headings, the
 * sentence on why there is no net worth, and nothing of Pro's. Pro: Owed
 * today with its two parts (thesis S5), owed accounts and people together
 * under the owner's headings, a card's bill from the next repeating move into
 * it, and one plus that opens the add form on Owed. Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {DebtsScreen} from '../../../../../src/features/money/screens/DebtsScreen';
import {createAccount} from '../../../../../src/data/services/accountService';
import {createDebt} from '../../../../../src/data/services/debtService';
import {createRule} from '../../../../../src/data/services/recurringService';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import {SheetManager} from 'react-native-actions-sheet';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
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

const showSheet = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);

let seed: AccountsSeed;
let riya = '';
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0, bank 5,000, card owing 1,500, fund 9,000
  riya = await services.createDebtor('Riya', seed.userId, 'user', 'Friends', '#222222');
  await createDebt(seed.userId, 700, 'lent', riya, '2026-11-08T10:00:00', 'Lend');
  setMockTranslations({
    'accounts.youOweLower': 'you owe {{amount}}',
    'debtsTab.owedToYouLower': 'owed to you {{amount}}',
    'debtsTab.youOwePart': 'You owe {{amount}}',
    'debtsTab.owedToYouPart': 'Owed to you {{amount}}',
    'debtsTab.bill': 'Bill {{amount}} on {{date}}',
    'debtsTab.lastEntry': 'Last entry',
    'debtsTab.rowOwesYou': 'Owes you · {{line}}',
    'debtsTab.rowYouOwe': 'You owe · {{line}}',
  });
  jest.mocked(navigate).mockClear();
  showSheet.mockClear();
  resetDialogs();
});
afterEach(() => {
  setMockTranslations({});
  setEntitlement();
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async () => {
  await renderInApp(<DebtsScreen />);
  await settle();
  await settle();
};

it('free: two tiles, people under their heading with its subtotal, the sentence, and nothing of Pro’s', async () => {
  await services.createDebtor('Baba', seed.userId, 'user', 'Family', '#222222');
  await show();
  expect(screen.getByTestId('debts-tiles')).toBeTruthy();
  expect(screen.getByText('accounts.lineYouOwe')).toBeTruthy();
  expect(screen.getByText('accounts.lineOwedToYou')).toBeTruthy();
  expect(screen.getByText('Friends')).toBeTruthy();
  expect(screen.getByText('owed to you ₹700')).toBeTruthy();
  expect(screen.getByText('Riya')).toBeTruthy();
  expect(screen.getByText('Owes you · Last entry')).toBeTruthy();
  expect(screen.getByText('Family')).toBeTruthy();
  expect(screen.getByText('debtsTab.nothingBetween')).toBeTruthy();
  expect(screen.getByText('debtsTab.noNetWorth')).toBeTruthy();
  // The accounts exist in the database (a lapsed Pro user's), and none of them shows.
  expect(screen.queryByText('Amex')).toBeNull();
  expect(screen.queryByTestId('debts-owed')).toBeNull();
  await fireEvent.press(screen.getByLabelText('debts.addToDebts'));
  expect(navigate).toHaveBeenLastCalledWith('AddDebtorScreen');
  await fireEvent.press(screen.getByText('Riya'));
  expect(navigate).toHaveBeenLastCalledWith('IndividualDebtsScreen', {debtorId: riya});
});

it('Edit headings opens the sheet with every heading, its count and its rows', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText('debtsTab.editHeadings'));
  expect(showSheet).toHaveBeenCalledWith(
    'edit-headings-sheet',
    expect.objectContaining({
      payload: expect.objectContaining({
        headings: [expect.objectContaining({label: 'Friends', count: 1, rows: {accountIds: [], debtorIds: [riya]}})],
      }),
    }),
  );
});

it('swipe right edits a person; left asks, then deletes a person with no entries', async () => {
  const mona = await services.createDebtor('Mona', seed.userId, 'user', 'Friends', '#222222');
  await show();
  await fireEvent(screen.getByTestId('swipe-Riya'), 'accessibilityAction', {nativeEvent: {actionName: 'edit'}});
  expect(navigate).toHaveBeenLastCalledWith('UpdateDebtorScreen', {debtorId: riya});
  await fireEvent(screen.getByTestId('swipe-Mona'), 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
  await settle();
  expect(dialogsSaid()).toEqual(['warning: debtor.deleteConfirm']);
  expect(await services.getDebtorByDebtorId(mona)).toBeNull();
});

it('a person with entries is refused at once, with the reason and no question first (DEBT-1, DEBT-4, §19 G15)', async () => {
  // Riya's only row names no account: under G2 it went through the default account.
  await show();
  await fireEvent(screen.getByTestId('swipe-Riya'), 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
  await settle();
  expect(dialogsSaid()).toEqual(['info: debtsTab.personInUse']);
  expect(await services.getDebtorByDebtorId(riya)).not.toBeNull();
});

it('a person with an entry through an account is refused at once too', async () => {
  await createDebt(seed.userId, 100, 'rent', riya, '2026-11-09T10:00:00', 'Lend', {accountId: seed.bank});
  await show();
  await fireEvent(screen.getByTestId('swipe-Riya'), 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
  await settle();
  expect(dialogsSaid()).toEqual(['info: debtsTab.personInUse']);
  expect(await services.getDebtorByDebtorId(riya)).not.toBeNull();
});

describe('with Pro', () => {
  beforeEach(() => setEntitlement({state: 'lifetime'}));

  it('Owed today with its two parts, then owed accounts and people under the owner’s headings', async () => {
    await createAccount(seed.userId, {
      name: 'Bike loan',
      type: 'loan',
      openingBalance: -20_000,
      openingDate: null,
      icon: 'hand-coins',
      color: '',
    });
    await show();
    // You owe 1,500 on the card and 20,000 on the loan; Riya owes you 700. Owed: 21,500 less 700.
    expect(screen.getByText('₹20,800')).toBeTruthy();
    expect(screen.getByText('You owe ₹21,500')).toBeTruthy();
    expect(screen.getByText('Owed to you ₹700')).toBeTruthy();
    expect(screen.getByText('debtsTab.owedSentence')).toBeTruthy();
    expect(screen.getByText('accounts.headCards')).toBeTruthy();
    expect(screen.getByText('you owe ₹1,500')).toBeTruthy();
    expect(screen.getByText('accounts.headLoans')).toBeTruthy();
    expect(screen.getByText('you owe ₹20,000')).toBeTruthy();
    expect(screen.getByText('Friends')).toBeTruthy();
    expect(screen.getByText('owed to you ₹700')).toBeTruthy();
    expect(screen.getByText('Amex')).toBeTruthy();
    expect(screen.getByText('Bike loan')).toBeTruthy();
    // What is held is the Money tab's: the bank and the fund are not here.
    expect(screen.queryByText('HDFC')).toBeNull();
    expect(screen.queryByText('Index fund')).toBeNull();
    expect(screen.queryByText('debtsTab.noNetWorth')).toBeNull();
    // No Pay bill buttons: a bill is paid from the card's own screen (Move).
    expect(screen.queryByText('accounts.payBill')).toBeNull();
  });

  it('a card’s line is its next repeating bill', async () => {
    await createRule(
      seed.userId,
      {
        target: 'transfer',
        title: 'Card bill',
        categoryId: '',
        accountId: seed.bank,
        toAccountId: seed.card,
        amount: 500,
        cadence: 'monthly',
        interval: 1,
        startDate: shiftIsoDay(todayIsoDay(), 5),
        endDate: null,
        remindDaysBefore: null,
      },
      todayIsoDay(),
    );
    await show();
    expect(screen.getByText(/^You owe · Bill ₹500 on /)).toBeTruthy();
  });

  it('the plus opens the add form on Owed; a row opens its account screen', async () => {
    await show();
    await fireEvent.press(screen.getByLabelText('debts.addToDebts'));
    expect(navigate).toHaveBeenLastCalledWith('AccountFormScreen', {side: 'owed'});
    expect(showSheet).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Riya'));
    expect(navigate).toHaveBeenLastCalledWith('AccountScreen', {debtorId: riya});
    await fireEvent.press(screen.getByText('Amex'));
    expect(navigate).toHaveBeenLastCalledWith('AccountScreen', {accountId: seed.card});
  });
});
