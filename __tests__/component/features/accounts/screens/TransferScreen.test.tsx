/**
 * Move money (boards a-move, a-paybill, a-lend; the lead's decision
 * 2026-11-22): From and To list every open account on Money and Debts and
 * every person. Account to account is a transfer (and may repeat); account
 * to person a lend through the account; person to account a borrow through
 * it; person to person is refused. "After this:" shows both new balances
 * with their words. An edit sends only what changed and can delete. Real
 * LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import en from '../../../../../src/i18n/locales/en.json';
import {database} from '../../../../../src/data/database/database';
import {TransferScreen} from '../../../../../src/features/accounts/screens/TransferScreen';
import {createTransfer, getTransferById} from '../../../../../src/data/services/transferService';
import {getRules} from '../../../../../src/data/services/recurringService';
import {createAccount} from '../../../../../src/data/services/accountService';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {formatDate} from '../../../../../src/domain/dates';
import {nextRepeatOf} from '../../../../../src/features/accounts/hooks/useTransferForm';
import type {IsoDay} from '../../../../../src/domain/types';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';

type Params = {
  transferId?: string;
  fromAccountId?: string;
  toAccountId?: string;
  fromDebtorId?: string;
  toDebtorId?: string;
  amount?: number;
};
let mockParams: Params | undefined;
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: mockParams}),
}));

const ACCOUNTS_ENGLISH = Object.fromEntries(
  Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text]),
);

let seed: AccountsSeed;
let yuva = '';
const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD
beforeEach(async () => {
  seed = await seedAccounts(); // Cash 0 (default), HDFC 5,000, Amex owing 1,500, Index fund 9,000
  yuva = await services.createDebtor('Yuva', seed.userId, null, 'Friends', null);
  resetDialogs();
  jest.mocked(goBack).mockClear();
  setEntitlement({state: 'lifetime'});
  setMockTranslations({...ACCOUNTS_ENGLISH, 'money.move': 'Move'});
});
afterEach(() => {
  jest.restoreAllMocks();
  setEntitlement();
  setMockTranslations({});
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async (params?: Params) => {
  mockParams = params;
  await renderInApp(<TransferScreen />);
  await settle();
  await settle();
};
const typeAmount = async (amount: string) => {
  await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), amount);
  await settle();
};
const move = async () => {
  await fireEvent.press(screen.getByRole('button', {name: 'Move'}));
  await settle();
};
const rows = async (table: string) =>
  (await database.get(table).query().unsafeFetchRaw()) as Array<Record<string, unknown>>;

it('moves money between two accounts and says both balances after it', async () => {
  await show({fromAccountId: seed.bank, toAccountId: seed.fund});
  expect(screen.getByLabelText('From, HDFC · ₹5,000')).toBeTruthy();
  expect(screen.getByLabelText('To, Index fund · ₹9,000')).toBeTruthy();
  await typeAmount('2000');
  expect(screen.getByText('After this: HDFC ₹3,000 · Index fund ₹11,000.')).toBeTruthy();
  expect(screen.getByText(/^A move is between two of your own accounts\./)).toBeTruthy();
  expect(screen.getByText(/^From and To list every account on Money and Debts\./)).toBeTruthy();
  await move();
  expect(await rows('transfers')).toEqual([
    expect.objectContaining({from_account_id: seed.bank, to_account_id: seed.fund, amount: 2000, date: today}),
  ]);
  expect(goBack).toHaveBeenCalled();
});

it('paying a card bill: To is the card with what you owe, From the default account', async () => {
  await show({toAccountId: seed.card});
  expect(screen.getByLabelText('To, Amex · you owe ₹1,500')).toBeTruthy();
  await typeAmount('500');
  expect(screen.getByText('After this: Cash −₹500 · Amex you owe ₹1,000.')).toBeTruthy();
  expect(screen.getByText('Interest or a late fee is separate: add it as Spent on the card.')).toBeTruthy();
  await move();
  expect(await rows('transfers')).toEqual([
    expect.objectContaining({from_account_id: seed.cash, to_account_id: seed.card, amount: 500}),
  ]);
});

it('lending to a person is a lend through the account, and does not repeat', async () => {
  await show({fromAccountId: seed.bank, toDebtorId: yuva});
  expect(screen.getByLabelText('To, Yuva · ₹0')).toBeTruthy();
  expect(screen.queryByLabelText(/^Repeat, /)).toBeNull();
  await typeAmount('2000');
  expect(screen.getByText('After this: HDFC ₹3,000 · Yuva owes you ₹2,000.')).toBeTruthy();
  expect(screen.getByText(/^Lending is not spending and borrowing is not money in\./)).toBeTruthy();
  await move();
  expect(await rows('debts')).toEqual([
    expect.objectContaining({debtor_id: yuva, account_id: seed.bank, amount: 2000, type: 'Lend'}),
  ]);
  expect(await rows('transfers')).toEqual([]);
});

it('a person in From is a borrow through the account; two people are refused', async () => {
  await show({fromDebtorId: yuva, toAccountId: seed.bank});
  await typeAmount('300');
  await move();
  expect(await rows('debts')).toEqual([
    expect.objectContaining({debtor_id: yuva, account_id: seed.bank, amount: 300, type: 'Borrow'}),
  ]);
  const baba = await services.createDebtor('Baba', seed.userId, null, 'Family', null);
  await show({fromDebtorId: yuva, toDebtorId: baba});
  await typeAmount('10');
  expect(screen.getByText(en.accounts.twoPeople)).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Move'})).toBeDisabled();
});

it('the picker lists accounts and people; the same end on both sides is refused', async () => {
  let listed: string[] = [];
  jest.spyOn(SheetManager, 'show').mockImplementation(async (_id, options) => {
    const payload = (options as {payload: {accounts: Array<{id: string}>; onSelect: (id: string) => void}}).payload; // the picker's own payload
    listed = payload.accounts.map(account => account.id);
    payload.onSelect(`a:${seed.bank}`);
    return undefined;
  });
  await show({fromAccountId: seed.bank});
  await fireEvent.press(screen.getByLabelText(/^To, /));
  expect(listed).toEqual(
    expect.arrayContaining([`a:${seed.cash}`, `a:${seed.bank}`, `a:${seed.card}`, `a:${seed.fund}`, `p:${yuva}`]),
  );
  expect(screen.getByText(en.accounts.sameAccount)).toBeTruthy();
});

it('a move between two accounts can repeat: saved now as the first entry of a rule from its day', async () => {
  await show({fromAccountId: seed.bank, toAccountId: seed.fund});
  await typeAmount('1000');
  await fireEvent.press(screen.getByLabelText('Repeat, Never'));
  await fireEvent.press(screen.getByText('Month'));
  await move();
  expect(await rows('transfers')).toHaveLength(1);
  expect(await getRules(seed.userId)).toEqual([
    expect.objectContaining({
      target: 'transfer',
      accountId: seed.bank,
      toAccountId: seed.fund,
      amount: 1000,
      cadence: 'monthly',
      startDate: today,
      nextRun: nextRepeatOf(today, 'monthly', today),
    }),
  ]);
});

it('an edit changes only what was changed, and Delete asks first', async () => {
  const id = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.fund,
    amount: 1000,
    date: today,
    note: 'SIP',
  });
  await show({transferId: id});
  await typeAmount('1200');
  await fireEvent.press(screen.getByText('common.update'));
  await settle();
  expect(await getTransferById(id)).toMatchObject({amount: 1200, note: 'SIP', fromAccountId: seed.bank});
  await show({transferId: id});
  await fireEvent.press(screen.getByText('common.delete'));
  await settle();
  expect(dialogsSaid()).toEqual([`warning: ${en.accounts.deleteTransferConfirm}`]);
  expect(await getTransferById(id)).toBeNull();
});

it('editing a transfer deleted elsewhere says so and cannot save it as a new one', async () => {
  await show({transferId: 'gone'});
  expect(screen.getByText('common.recordMissing')).toBeTruthy();
  await typeAmount('10');
  expect(screen.getByRole('button', {name: 'common.update'})).toBeDisabled();
  expect(await rows('transfers')).toEqual([]);
});

it('the footnote fits the ends: a card says "on the card", a loan or a person added with Pro does not (DEBT-5)', async () => {
  await show({fromAccountId: seed.bank, toAccountId: seed.card});
  expect(screen.getByText(en.accounts.moveFootCard)).toBeTruthy();
  const neha = await createAccount(seed.userId, {
    name: 'Neha',
    type: 'loan',
    kind: 'Friends',
    openingBalance: 300,
    openingDate: null,
    icon: '',
    color: '',
  });
  await show({fromAccountId: seed.bank, toAccountId: neha});
  expect(screen.getByText(en.accounts.moveFootLoan)).toBeTruthy();
  expect(screen.queryByText(en.accounts.moveFootCard)).toBeNull();
  await show({fromAccountId: seed.bank, toDebtorId: yuva});
  expect(screen.getByText(en.accounts.moveFootPerson)).toBeTruthy();
});
