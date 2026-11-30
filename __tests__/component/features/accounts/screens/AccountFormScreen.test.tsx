/**
 * Add account, one form for Money and Debts (boards a-add-account,
 * a-add-owed; build brief 2026-11-22): Name; Held or Owed; List under a
 * heading; a balance it already has, as of a day; priced (Held only, fixed
 * once made); I pay with this. The answers map to the stored types with no
 * schema change. An edit sends only what changed (L6). Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import en from '../../../../../src/i18n/locales/en.json';
import {AccountFormScreen} from '../../../../../src/features/accounts/screens/AccountFormScreen';
import {getAccountById, getAccounts} from '../../../../../src/data/services/accountService';
import {getAllDebtsByUserId} from '../../../../../src/data/services/debtService';
import {getAllDebtorsByUserId} from '../../../../../src/data/services/debtorService';
import type {AccountClass, AccountSide} from '../../../../../src/domain/accounts';
import {formatDate} from '../../../../../src/domain/dates';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';

type Params = {accountId?: string; side?: AccountSide; accountClass?: AccountClass};
let mockParams: Params | undefined;
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({params: mockParams}),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const ACCOUNTS_ENGLISH = Object.fromEntries(
  Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text]),
);

let seed: AccountsSeed;
const today = formatDate(undefined);
beforeEach(async () => {
  seed = await seedAccounts(); // Cash (default), HDFC bank, Amex card, Index fund investment
  await services.createDebtor('Anindita', seed.userId, null, 'Friends', null);
  resetDialogs();
  jest.mocked(goBack).mockClear();
  setMockTranslations(ACCOUNTS_ENGLISH);
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async (params?: Params) => {
  mockParams = params;
  await renderInApp(<AccountFormScreen />);
  await settle();
  await settle();
};
const named = async (name: string) => (await getAccounts(seed.userId)).find(account => account.name === name);
const add = async () => {
  await fireEvent.press(screen.getByRole('button', {name: 'Add'}));
  await settle();
};

it('from Money: Held chosen, the held headings offered, and a priced account is an investment', async () => {
  await show({side: 'held'});
  expect(screen.getByText('Add account')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Held (Money)', selected: true})).toBeTruthy();
  for (const heading of ['Cash', 'Bank', 'Funds']) {
    expect(screen.getByRole('button', {name: heading})).toBeTruthy();
  }
  expect(screen.queryByRole('button', {name: 'Cards'})).toBeNull();
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholder), 'Zerodha');
  await fireEvent.press(screen.getByRole('button', {name: 'Funds'}));
  await fireEvent(screen.getByTestId('has-balance'), 'valueChange', true);
  await fireEvent.changeText(screen.getByPlaceholderText('Balance'), '25000');
  expect(screen.getByText(en.accounts.openingSentence)).toBeTruthy();
  await fireEvent(screen.getByTestId('priced'), 'valueChange', true);
  // Priced is never paid with.
  expect(screen.getByTestId('pays-with').props['value']).toBe(false);
  expect(screen.getByText(/This cannot be changed later\.$/)).toBeTruthy();
  await add();
  const zerodha = await named('Zerodha');
  expect(zerodha).toMatchObject({type: 'investment', kind: ''});
  expect(await getAccountById(zerodha?.id ?? '')).toMatchObject({openingBalance: 25000, openingDate: today});
  expect(goBack).toHaveBeenCalled();
});

it('held and not paid with is "other", which no expense can name', async () => {
  await show({side: 'held'});
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholder), 'Locker');
  await fireEvent.press(screen.getByTestId('heading-new'));
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.groupPlaceholder), 'Deposit');
  await fireEvent(screen.getByTestId('pays-with'), 'valueChange', false);
  await add();
  expect(await named('Locker')).toMatchObject({type: 'other', kind: 'Deposit'});
});

it('from Debts: Owed chosen, no priced switch, the owed headings and people’s headings offered', async () => {
  await show({side: 'owed'});
  expect(screen.getByRole('button', {name: 'Owed (Debts)', selected: true})).toBeTruthy();
  expect(screen.queryByTestId('priced')).toBeNull();
  for (const heading of ['Cards', 'Loans', 'Friends']) {
    expect(screen.getByRole('button', {name: heading})).toBeTruthy();
  }
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholder), 'HDFC Regalia');
  await fireEvent.press(screen.getByRole('button', {name: 'Cards'}));
  await fireEvent(screen.getByTestId('has-balance'), 'valueChange', true);
  expect(screen.getByRole('button', {name: 'I owe', selected: true})).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText('Balance'), '12400');
  await add();
  const regalia = await named('HDFC Regalia');
  expect(regalia).toMatchObject({type: 'card', kind: ''});
  expect((await getAccountById(regalia?.id ?? ''))?.openingBalance).toBe(-12_400);
});

it('owed and not paid with is a loan under the owner’s heading; owed to me is above zero', async () => {
  await show({accountClass: 'card'});
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholder), 'Sayan');
  await fireEvent.press(screen.getByRole('button', {name: 'Friends'}));
  await fireEvent(screen.getByTestId('pays-with'), 'valueChange', false);
  await fireEvent(screen.getByTestId('has-balance'), 'valueChange', true);
  await fireEvent.press(screen.getByRole('button', {name: 'Owed to me'}));
  await fireEvent.changeText(screen.getByPlaceholderText('Balance'), '10000');
  await add();
  const sayan = await named('Sayan');
  expect(sayan).toMatchObject({type: 'loan', kind: 'Friends'});
  expect((await getAccountById(sayan?.id ?? ''))?.openingBalance).toBe(10_000);
});

it('"A person" on Owed is a name and a heading only: a debtor, no row; balance, priced and pays-with are gone', async () => {
  await show({side: 'owed'});
  await fireEvent(screen.getByTestId('is-person'), 'valueChange', true);
  expect(screen.queryByTestId('has-balance')).toBeNull();
  expect(screen.queryByPlaceholderText('Balance')).toBeNull();
  expect(screen.queryByTestId('pays-with')).toBeNull();
  expect(screen.queryByTestId('priced')).toBeNull();
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholder), 'Sayan');
  await fireEvent.press(screen.getByRole('button', {name: 'Friends'}));
  await add();
  expect(await named('Sayan')).toBeUndefined();
  const sayan = (await getAllDebtorsByUserId(seed.userId)).find(person => person.title === 'Sayan');
  expect(sayan?.type).toBe('Friends');
  expect(await getAllDebtsByUserId(seed.userId)).toEqual([]);
  expect(goBack).toHaveBeenCalledTimes(1);
});

it('an account with a balance from the start shows "From the start", not a day', async () => {
  await show({accountId: seed.bank}); // HDFC 5,000, no day
  expect(screen.getByText(en.accounts.fromTheStart)).toBeTruthy();
});

it('refuses a name already used and says why', async () => {
  await show({side: 'held'});
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholder), ' hdfc ');
  await add();
  expect(dialogsSaid()).toEqual([`error: ${en.accounts.nameTaken}`]);
  expect(goBack).not.toHaveBeenCalled();
});

it('an edit sends only what changed, and priced cannot be changed', async () => {
  await show({accountId: seed.fund});
  expect(screen.getByText('Edit account')).toBeTruthy();
  expect(screen.getByTestId('priced').props['value']).toBe(true);
  expect(screen.getByTestId('priced').props['disabled']).toBe(true);
  // No stored type is owed and priced: the side stays Held.
  expect(screen.getByRole('button', {name: 'Owed (Debts)'})).toBeDisabled();
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholder), 'Index fund 2');
  await fireEvent.press(screen.getByRole('button', {name: 'common.update'}));
  await settle();
  expect(await getAccountById(seed.fund)).toMatchObject({
    name: 'Index fund 2',
    type: 'investment',
    openingBalance: 9000,
    openingDate: null,
  });
});

it('"Make default" is offered on a bank, never on a card or a priced fund (ACC-2)', async () => {
  await show({accountId: seed.bank});
  expect(screen.getByText('Make default')).toBeTruthy();
  for (const accountId of [seed.card, seed.fund]) {
    await show({accountId});
    expect(screen.queryByText('Make default')).toBeNull();
  }
});

it('switching Owed to Held keeps the balance: the mark never changes it (ACC-1)', async () => {
  await show({accountId: seed.card});
  await fireEvent.press(screen.getByRole('button', {name: 'Held (Money)'}));
  await settle();
  await fireEvent.press(screen.getByRole('button', {name: 'common.update'}));
  await settle();
  expect((await getAccountById(seed.card))?.openingBalance).toBe(-1500);
});

it('editing a card keeps what is owed as stored, and can close it', async () => {
  await show({accountId: seed.card});
  expect(screen.getByRole('button', {name: 'Owed (Debts)', selected: true})).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'common.update'}));
  await settle();
  expect(await getAccountById(seed.card)).toMatchObject({type: 'card', openingBalance: -1500, openingDate: null});
  await show({accountId: seed.card});
  await fireEvent.press(screen.getByText('Close account'));
  await settle();
  expect((await getAccountById(seed.card))?.active).toBe(false);
});

// iOS walk 2026-11-29 (IOS-5): on Debts the Balance field opened a number pad, which has no
// return key on iOS, and the keyboard hid Add with no way to close it but a tap outside. It now
// opens the keyboard Money's Balance uses, with a Done key, and the page makes room for it. A
// minus typed on that keyboard is dropped: which way the balance runs is "I owe" / "Owed to me".
it('the owed Balance field has a Done key, and a minus typed there does not turn what is owed round (IOS-5)', async () => {
  await show({side: 'owed'});
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholder), 'QA Card');
  await fireEvent.press(screen.getByRole('button', {name: 'Cards'}));
  await fireEvent(screen.getByTestId('has-balance'), 'valueChange', true);
  const balance = screen.getByPlaceholderText('Balance');
  expect(balance.props['keyboardType']).not.toBe('decimal-pad');
  expect(balance.props['keyboardType']).not.toBe('number-pad');
  expect(balance.props['returnKeyType']).toBe('done');
  const [page] = screen.container.queryAll(node => node.type === 'RCTScrollView');
  expect(page?.props['automaticallyAdjustKeyboardInsets']).toBe(true);
  await fireEvent.changeText(balance, '-5000');
  await add();
  expect((await getAccountById((await named('QA Card'))?.id ?? ''))?.openingBalance).toBe(-5_000);
});
