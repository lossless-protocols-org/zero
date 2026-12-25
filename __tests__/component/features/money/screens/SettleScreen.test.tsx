/**
 * Settle up (board a-settle; design §19 G3): what happened, the amount, the
 * account the money went through (Pro) or the category (a debt let go), the
 * after-line, and Settle. Paid back is a move through the account; let go is
 * Spent on the default account. Free has no account to choose. Real LokiJS
 * database, the app's own English.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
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
  anindita = await services.createDebtor('Mira', seed.userId, 'user', 'Friends', '#222222');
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
  beforeEach(() => setEntitlement({state: 'subscribed'}));

  it('paid me back: into the default account, all that stands, a move', async () => {
    await show();
    expect(screen.getByText('Owes you ₹1,000')).toBeTruthy();
    // F128: the Into field says the account with its balance, as Move money's ends do.
    expect(screen.getByLabelText('Into, Cash · ₹0')).toBeTruthy();
    expect(screen.getByText('After this: Mira ₹0 · Cash ₹1,000. A move: net worth does not change.')).toBeTruthy();
    // SE2: while paying back, a pointer to the other way, for when no money changed hands.
    expect(screen.getByText('Or pick “I let it go” if no money changed hands.')).toBeTruthy();
    // P5-S1: no let-go note under "Paid back" (it showed whatever the way); the after line is meta 13.
    expect(screen.queryByText(/asks for a category/)).toBeNull();
    expect(StyleSheet.flatten(screen.getByText(/^After this: /).props['style']).fontSize).toBe(13);
    await fireEvent.press(screen.getByRole('button', {name: 'Settle'}));
    await settle();
    expect(await rows('debts')).toContainEqual(
      expect.objectContaining({debtor_id: anindita, account_id: seed.cash, amount: 1000, type: 'Borrow'}),
    );
    expect(goBack).toHaveBeenCalled();
  });

  it('I let it go: part of it, as Spent under a category, through the default account', async () => {
    await show();
    await fireEvent.press(screen.getByRole('radio', {name: 'I let it go'}));
    // SE2: letting go, "After this" already says what it does; no second line says it again, and no pointer.
    expect(screen.queryByText(/asks for a category/)).toBeNull();
    expect(screen.queryByText(/if no money changed hands/)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '400');
    await settle();
    // SE1: no category is chosen for the user; it is picked (it used to be the first one, silently).
    await fireEvent.press(screen.getByRole('radio', {name: 'Snacks'}));
    expect(screen.queryByLabelText(/^Into, /)).toBeNull();
    expect(screen.getByText('After this: Mira owes you ₹600. ₹400 is Spent, and net worth falls by it.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', {name: 'Settle'}));
    await settle();
    expect(await rows('expenses')).toEqual([
      expect.objectContaining({category_id: seed.snacks, account_id: seed.cash, amount: 400, title: 'Mira'}),
    ]);
    expect(await rows('debts')).toContainEqual(
      expect.objectContaining({debtor_id: anindita, account_id: seed.cash, amount: 400, type: 'Borrow'}),
    );
  });

  it('let go with no category: the chips are open, Settle is disabled and says why, and nothing is written', async () => {
    await show();
    await fireEvent.press(screen.getByRole('radio', {name: 'I let it go'}));
    await settle();
    // SE1: the category chips open on let go, with none chosen.
    expect(screen.getByRole('radio', {name: 'Snacks'}).props['accessibilityState']).toEqual({checked: false});
    // SE3: the row that opens them is hidden while they are open.
    expect(screen.queryByLabelText(/^Category, /)).toBeNull();
    expect(screen.getByText('Pick a category')).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Settle'})).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', {name: 'Settle'}));
    await settle();
    expect(await rows('expenses')).toEqual([]);
    // Picked: the chips close, the row says what was picked, and Settle is on.
    await fireEvent.press(screen.getByRole('radio', {name: 'Snacks'}));
    expect(screen.queryByRole('radio', {name: 'Snacks'})).toBeNull();
    expect(screen.getByLabelText('Category, Snacks')).toBeTruthy();
    expect(screen.queryByText('Pick a category')).toBeNull();
    expect(screen.getByRole('button', {name: 'Settle'})).not.toBeDisabled();
  });

  // F163 part 1, ruling A2: money settled lands in cash or a bank; a card or a loan is paid with a Move.
  it('offers only held accounts as Into', async () => {
    const show$ = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
    await show();
    await fireEvent.press(screen.getByLabelText(/^Into, /));
    const payload = show$.mock.calls.at(-1)?.[1] as {
      payload: {accounts: Array<{id: string}>; groups: Array<{label: string; ids: readonly string[]}>};
    }; // the account picker's own payload
    expect(payload.payload.accounts.map(account => account.id)).toEqual([seed.cash, seed.bank, seed.fund]);
    // No Owed heading left standing empty.
    expect(payload.payload.groups.map(group => group.ids.length > 0)).not.toContain(false);
    expect(payload.payload.groups.flatMap(group => group.ids)).not.toContain(seed.card);
    show$.mockRestore();
  });

  // F130: switching the way back clears the let-go category, so a later let go asks again.
  it('clears the let-go category when the way switches back to Paid me back', async () => {
    await show();
    await fireEvent.press(screen.getByRole('radio', {name: 'I let it go'}));
    await settle();
    await fireEvent.press(screen.getByRole('radio', {name: 'Snacks'}));
    expect(screen.getByLabelText('Category, Snacks')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', {name: 'Paid me back'}));
    await fireEvent.press(screen.getByRole('radio', {name: 'I let it go'}));
    await settle();
    expect(screen.queryByLabelText('Category, Snacks')).toBeNull();
    expect(screen.getByRole('radio', {name: 'Snacks'}).props['accessibilityState']).toEqual({checked: false});
    expect(screen.getByRole('button', {name: 'Settle'})).toBeDisabled();
  });

  it('refuses more than stands between you', async () => {
    await show();
    await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '1500');
    await settle();
    expect(screen.getByRole('button', {name: 'Settle'})).toBeDisabled();
  });

  // Audit 2026-12-24 (B144, case SET-105): too much is said as it is typed, not only once the field
  // loses focus (on Android a hidden keyboard leaves it focused), as Refund already says it.
  it('says why Settle is off while more than stands is still being typed', async () => {
    await show();
    await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '1000.01');
    expect(screen.getByText('That is more than stands between you (₹1,000).')).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Settle'})).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '1000');
    expect(screen.queryByText(/^That is more than stands/)).toBeNull();
  });
});

it('free: no account to choose; the default account takes it', async () => {
  await show();
  expect(screen.queryByLabelText(/^Into, /)).toBeNull();
  expect(screen.getByText('After this: Mira ₹0.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Settle'}));
  await settle();
  expect(await rows('debts')).toContainEqual(
    expect.objectContaining({debtor_id: anindita, amount: 1000, type: 'Borrow', account_id: seed.cash}),
  );
});
