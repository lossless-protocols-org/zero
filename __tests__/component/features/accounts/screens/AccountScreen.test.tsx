/**
 * One account, or one person read as an account (boards a-account, a-card,
 * a-priced, a-person): the balance today with its word, the last count,
 * Check balance (Update value when priced; none on a person) and Move; the
 * month so far as the account of its change (thesis F7), or since the start
 * with its Opening on a priced account; then the entries by day, each opening
 * where it is edited. Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import en from '../../../../../src/i18n/locales/en.json';
import {AccountScreen} from '../../../../../src/features/accounts/screens/AccountScreen';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import {createTransfer} from '../../../../../src/data/services/transferService';
import {createRefund} from '../../../../../src/data/services/refundService';
import {createDebt} from '../../../../../src/data/services/debtService';
import {createAccount} from '../../../../../src/data/services/accountService';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {formatDate, shiftIsoDay} from '../../../../../src/domain/dates';
import {getMonthNames} from '../../../../../src/platform/dateFormat';
import type {IsoDay} from '../../../../../src/domain/types';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {store} from '../../../../../src/store/store';
import {fetchDebtors} from '../../../../../src/store/slices/debtorDataSlice';

let mockParams: {accountId: string} | {debtorId: string} = {accountId: ''};
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: mockParams}),
}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

const ACCOUNTS_ENGLISH = Object.fromEntries(
  Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text]),
);

let seed: AccountsSeed;
const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0 (default), HDFC 5,000, Amex owing 1,500, Index fund 9,000
  resetDialogs();
  jest.mocked(navigate).mockClear();
  setMockTranslations({...ACCOUNTS_ENGLISH, 'money.move': 'Move'});
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async (params: typeof mockParams) => {
  mockParams = params;
  await renderInApp(<AccountScreen />);
  await settle();
  await settle();
};
const line = (label: string) => screen.getByLabelText(new RegExp(`^${label}, `));

it('shows the balance, the month as the account of its change, and every entry where it is edited', async () => {
  const shoes = await services.createExpense(seed.userId, 'Shoes', 3000, '', seed.snacks, `${today}T08:00:00`, {
    accountId: seed.bank,
  });
  await createRefund(shoes, {amount: 500, date: `${today}T09:00:00`, note: ''});
  const sip = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.fund,
    amount: 1000,
    date: today,
    note: 'SIP',
  });
  await show({accountId: seed.bank});
  const top = screen.getByTestId('account-balance');
  expect(within(top).getByText(/^Balance · today, /)).toBeTruthy();
  // 5,000 − 3,000 + 500 − 1,000
  expect(within(top).getByText('₹1,500')).toBeTruthy();
  expect(within(top).getByText('Never checked')).toBeTruthy();
  expect(line('Money in').props['accessibilityLabel']).toBe('Money in, ₹0');
  expect(line('Spent').props['accessibilityLabel']).toBe('Spent, −₹2,500');
  expect(line('Moves in less moves out').props['accessibilityLabel']).toBe('Moves in less moves out, −₹1,000');
  expect(line('Unexplained').props['accessibilityLabel']).toBe('Unexplained, ₹0');
  expect(line('Change').props['accessibilityLabel']).toBe('Change, −₹3,500');
  expect(screen.getByText('To Index fund')).toBeTruthy();
  expect(screen.getByText('Move · SIP')).toBeTruthy();
  // The refund row carries its expense's title too: money back for those shoes.
  expect(screen.getByLabelText('Shoes, Got money back · Snacks, +₹500')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Shoes, Snacks, −₹3,000'));
  expect(navigate).toHaveBeenLastCalledWith('UpdateTransactionScreen', {expenseId: shoes});
  await fireEvent.press(screen.getByText('To Index fund'));
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {transferId: sip});
  await fireEvent.press(screen.getByLabelText('Check balance'));
  expect(navigate).toHaveBeenLastCalledWith('ReconcileScreen', {accountId: seed.bank});
  await fireEvent.press(screen.getByLabelText('Move'));
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {fromAccountId: seed.bank});
});

it('a count that matched says so, and removing it asks first', async () => {
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: today, note: ''});
  await show({accountId: seed.bank});
  expect(screen.getByText(/^Checked .* · it matched$/)).toBeTruthy();
  answerNextDialog(false);
  await fireEvent.press(screen.getByText('Checked: ₹5,000'));
  await settle();
  expect(dialogsSaid()).toEqual([`warning: ${en.accounts.removeCheckpointConfirm}`]);
});

it('a card says what you owe, below zero = you owe, and Move pays into it', async () => {
  await show({accountId: seed.card});
  const top = screen.getByTestId('account-balance');
  expect(within(top).getByText(/^You owe · today, /)).toBeTruthy();
  expect(within(top).getByText('₹1,500')).toBeTruthy();
  expect(screen.getByText('below zero = you owe')).toBeTruthy();
  expect(screen.getByLabelText(/^On .*, −₹1,500$/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Check what you owe'));
  expect(navigate).toHaveBeenLastCalledWith('ReconcileScreen', {accountId: seed.card});
  await fireEvent.press(screen.getByLabelText('Move'));
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {toAccountId: seed.card});
});

it('a priced account reads since the start: Opening, moves, value change, and its Opening at the start', async () => {
  await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9200, date: today, note: ''});
  await show({accountId: seed.fund});
  expect(screen.getByText(/^Value as checked .* · no entries since$/)).toBeTruthy();
  expect(screen.getByText('Since the start')).toBeTruthy();
  expect(screen.getByLabelText('Opening, ₹9,000')).toBeTruthy();
  expect(line('Value change').props['accessibilityLabel']).toBe('Value change, +₹200');
  expect(line('Balance').props['accessibilityLabel']).toBe('Balance, ₹9,200');
  expect(screen.getByText('Checked: ₹9,200')).toBeTruthy();
  expect(screen.getByText('At the start')).toBeTruthy();
  expect(screen.getByText('What it already held. In no period.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Update value'));
  expect(navigate).toHaveBeenLastCalledWith('ReconcileScreen', {accountId: seed.fund});
});

it('a person is the same screen: their balance from the debt rows, every row a move, no count', async () => {
  const anindita = await services.createDebtor('Anindita', seed.userId, null, 'Friends', null);
  await createDebt(seed.userId, 2000, '', anindita, `${today}T10:00:00`, 'Lend', {accountId: seed.bank});
  // A row with no account went through the default account (§19 G2 reading (a)).
  await createDebt(seed.userId, 500, 'Paid back', anindita, `${today}T11:00:00`, 'Borrow');
  await show({debtorId: anindita});
  const top = screen.getByTestId('account-balance');
  expect(within(top).getByText(/^Owes you · today, /)).toBeTruthy();
  expect(within(top).getByText('₹1,500')).toBeTruthy();
  expect(within(top).getByText('Never checked')).toBeTruthy();
  expect(screen.queryByLabelText('Check balance')).toBeNull();
  expect(screen.getByText('below zero = you owe')).toBeTruthy();
  expect(line('Moves in less moves out').props['accessibilityLabel']).toBe('Moves in less moves out, +₹1,500');
  expect(screen.getByText('From HDFC')).toBeTruthy();
  expect(screen.getByText('To Cash')).toBeTruthy();
  expect(screen.getByText('Move · Paid back')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Move'));
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {toDebtorId: anindita});
  // Settle up (board a-settle) is the person's third button.
  await fireEvent.press(screen.getByLabelText('debtsTab.settleUp'));
  expect(navigate).toHaveBeenLastCalledWith('SettleScreen', {debtorId: anindita});
});

it('a loan or a card has no Settle up (canvas a-card draws none; a person is a debtor now, owner decision 1)', async () => {
  const carLoan = await createAccount(seed.userId, {
    name: 'Car loan',
    type: 'loan',
    kind: '',
    openingBalance: -300,
    openingDate: null,
    icon: '',
    color: '',
  });
  await show({accountId: carLoan});
  expect(screen.queryByLabelText('debtsTab.settleUp')).toBeNull();
  await show({accountId: seed.card});
  expect(screen.queryByLabelText('debtsTab.settleUp')).toBeNull();
});

it('with Pro, a 2.8 card tally opens with the move to a real account (A2); a person under Friends does not', async () => {
  await act(async () => setEntitlement({state: 'lifetime'}));
  const tally = await services.createDebtor('HDFC card', seed.userId, null, 'Credit Card', null);
  const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
  // Debts, the only way in, has read the people into the store.
  await act(async () => {
    await store.dispatch(fetchDebtors());
  });
  await show({debtorId: tally});
  expect(screen.getByText('debts.moveToCard')).toBeTruthy();
  await show({debtorId: asha});
  expect(screen.queryByText('debts.moveToCard')).toBeNull();
  await act(async () => resetEntitlement());
});

it('an account that no longer exists says so', async () => {
  await show({accountId: 'gone'});
  expect(screen.getByText('common.recordMissing')).toBeTruthy();
});

describe('rows before the period (audit 2026-11-29 H4, thesis P7)', () => {
  // The month starts on the 1st by default: the period is this calendar month.
  const seam = shiftIsoDay(`${today.slice(0, 7)}-01`, -1);
  const month = getMonthNames()[Number(today.slice(5, 7)) - 1] ?? '';

  it('a person with only older rows: each one opens where it is edited', async () => {
    const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
    const old = await createDebt(seed.userId, 700, 'October lend', asha, `${seam}T23:30:00`, 'Lend', {
      accountId: seed.bank,
    });
    await show({debtorId: asha});
    expect(screen.queryByText('Move · October lend')).toBeNull();
    await fireEvent.press(screen.getByText(`Before ${month}`));
    await settle();
    await settle();
    await fireEvent.press(screen.getByText('Move · October lend'));
    expect(navigate).toHaveBeenLastCalledWith('UpdateDebtScreen', {debtId: old});
    expect(screen.queryByText(`Before ${month}`)).toBeTruthy(); // now the title over the older rows
  });

  it('an account: an older count can be removed, and with nothing older it says so', async () => {
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4900, date: seam, note: ''});
    await show({accountId: seed.bank});
    await fireEvent.press(screen.getByText(`Before ${month}`));
    await settle();
    await settle();
    answerNextDialog(false);
    await fireEvent.press(screen.getByText('Checked: ₹4,900'));
    await settle();
    expect(dialogsSaid()).toEqual([`warning: ${en.accounts.removeCheckpointConfirm}`]);
    await show({accountId: seed.cash});
    await fireEvent.press(screen.getByText(`Before ${month}`));
    await settle();
    await settle();
    expect(screen.getByText(`Nothing before ${month}`)).toBeTruthy();
  });

  it('a priced account lists since the start and offers nothing older', async () => {
    await show({accountId: seed.fund});
    expect(screen.queryByText(`Before ${month}`)).toBeNull();
  });
});
