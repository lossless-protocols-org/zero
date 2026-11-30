/**
 * Settle up (board a-settle; design §19 G3): what happened, the amount, the
 * account the money went through (Pro) or the category (a debt let go), the
 * after-line, and Settle. Paid back is a move through the account; let go is
 * Spent on the default account. Free has no account to choose. Real LokiJS
 * database, the app's own English.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import en from '../../../../../src/i18n/locales/en.json';
import {database} from '../../../../../src/data/database/database';
import {SettleScreen} from '../../../../../src/features/money/screens/SettleScreen';
import {createDebt} from '../../../../../src/data/services/debtService';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {resetDialogs} from '../../../../harness/mocks/dialogs';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';

let mockParams: {debtorId: string} | undefined;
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

const english = (namespace: 'accounts' | 'debtsTab') =>
  Object.fromEntries(Object.entries(en[namespace]).map(([key, text]) => [`${namespace}.${key}`, text]));

let seed: AccountsSeed;
let anindita = '';
beforeEach(async () => {
  seed = await seedAccounts(); // Cash 0 (default), HDFC 5,000, Amex owing 1,500, Index fund 9,000
  anindita = await services.createDebtor('Anindita', seed.userId, 'user', 'Friends', '#222222');
  await createDebt(seed.userId, 1000, 'lent', anindita, '2026-11-04T10:00:00', 'Lend', {accountId: seed.bank});
  resetDialogs();
  jest.mocked(goBack).mockClear();
  setMockTranslations({...english('accounts'), ...english('debtsTab')});
});
afterEach(() => {
  setEntitlement();
  setMockTranslations({});
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async () => {
  mockParams = {debtorId: anindita};
  await renderInApp(<SettleScreen />);
  await settle();
  await settle();
};
const rows = async (table: string) =>
  (await database.get(table).query().unsafeFetchRaw()) as Array<Record<string, unknown>>;

describe('with Pro', () => {
  beforeEach(() => setEntitlement({state: 'lifetime'}));

  it('paid me back: into the default account, all that stands, a move', async () => {
    await show();
    expect(screen.getByText('Owes you ₹1,000')).toBeTruthy();
    expect(screen.getByLabelText('Into, Cash')).toBeTruthy();
    expect(screen.getByText('After this: Anindita ₹0 · Cash ₹1,000. A move: net worth does not change.')).toBeTruthy();
    expect(screen.getByText(/^“I let it go” asks for a category in place of an account\./)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', {name: 'Settle'}));
    await settle();
    expect(await rows('debts')).toContainEqual(
      expect.objectContaining({debtor_id: anindita, account_id: seed.cash, amount: 1000, type: 'Borrow'}),
    );
    expect(goBack).toHaveBeenCalled();
  });

  it('I let it go: part of it, as Spent under a category, through the default account', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', {name: 'I let it go'}));
    await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '400');
    await settle();
    expect(screen.queryByLabelText(/^Into, /)).toBeNull();
    expect(
      screen.getByText('After this: Anindita owes you ₹600. ₹400 is Spent, and net worth falls by it.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', {name: 'Settle'}));
    await settle();
    expect(await rows('expenses')).toEqual([
      expect.objectContaining({category_id: seed.snacks, account_id: seed.cash, amount: 400, title: 'Anindita'}),
    ]);
    expect(await rows('debts')).toContainEqual(
      expect.objectContaining({debtor_id: anindita, account_id: seed.cash, amount: 400, type: 'Borrow'}),
    );
  });

  it('refuses more than stands between you', async () => {
    await show();
    await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '1500');
    await settle();
    expect(screen.getByRole('button', {name: 'Settle'})).toBeDisabled();
  });
});

it('free: no account to choose; the default account takes it', async () => {
  await show();
  expect(screen.queryByLabelText(/^Into, /)).toBeNull();
  expect(screen.getByText('After this: Anindita ₹0.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Settle'}));
  await settle();
  expect(await rows('debts')).toContainEqual(
    expect.objectContaining({debtor_id: anindita, amount: 1000, type: 'Borrow', account_id: seed.cash}),
  );
});
