/**
 * Add account, one form for Money and Debts (boards a-add-account,
 * a-add-owed; build brief 2026-11-22): Name; Held or Owed; List under a
 * heading; a balance it already has, as of a day; priced (Held only, fixed
 * once made); I pay with this. The answers map to the stored types with no
 * schema change. An edit sends only what changed (L6). Real LokiJS database.
 * Design audit 2026-12: the switches are ToggleRows (X8: the row is the switch, pressed to flip)
 * and Held / Owed a SegmentedControl (X12: radios, checked).
 * Phase 5: a fixed mark on Edit is a line with its reason, not a dead switch
 * (A10); "A person" retitles the form and its name field (A13), and an owed
 * account is offered the owed headings, not the people's (A13); the name's
 * example follows the side (A18); the balance is an AmountInput (K1: signed
 * on Held, the decimal pad with Done on Owed).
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
import {StorageService} from '../../../../../src/platform/storage';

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

// F116: the balance row stacks at large text; every other test runs at the default size.
const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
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
afterEach(() => {
  setMockTranslations({});
  mockWindow.fontScale = 1;
});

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
  expect(screen.getByRole('radio', {name: 'Held (Money)', checked: true})).toBeTruthy();
  for (const heading of ['Cash', 'Bank', 'Funds']) {
    expect(screen.getByRole('radio', {name: heading})).toBeTruthy();
  }
  expect(screen.queryByRole('radio', {name: 'Cards'})).toBeNull();
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderHeld), 'Zerodha');
  await fireEvent.press(screen.getByRole('radio', {name: 'Funds'}));
  await fireEvent.press(screen.getByTestId('has-balance'));
  await fireEvent.changeText(screen.getByLabelText(en.accounts.balanceTodayLabel), '25000');
  expect(screen.getByText(en.accounts.openingBalanceSentence)).toBeTruthy();
  // The Funds heading already marks it priced (A11); the row is a switch now, so a press would turn it off.
  expect(screen.getByTestId('priced').props['accessibilityState']).toEqual(expect.objectContaining({checked: true}));
  // Priced is never paid with: said as a fixed line with its reason (A10).
  expect(screen.queryByTestId('pays-with')).toBeNull();
  expect(screen.getByText(en.accounts.paysFixedPriced)).toBeTruthy();
  expect(screen.getByText(/This cannot be changed later\.$/)).toBeTruthy();
  await add();
  const zerodha = await named('Zerodha');
  expect(zerodha).toMatchObject({type: 'investment', kind: ''});
  expect(await getAccountById(zerodha?.id ?? '')).toMatchObject({openingBalance: 25000, openingDate: today});
  expect(goBack).toHaveBeenCalled();
});

it('held and not paid with is "other", which no expense can name', async () => {
  await show({side: 'held'});
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderHeld), 'Locker');
  await fireEvent.press(screen.getByTestId('heading-new'));
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.groupPlaceholder), 'Deposit');
  await fireEvent.press(screen.getByTestId('pays-with'));
  await add();
  expect(await named('Locker')).toMatchObject({type: 'other', kind: 'Deposit'});
});

it('from Debts: Owed chosen, no priced switch, the owed headings offered and not the people’s (A13)', async () => {
  await show({side: 'owed'});
  expect(screen.getByRole('radio', {name: 'Owed (Debts)', checked: true})).toBeTruthy();
  expect(screen.queryByTestId('priced')).toBeNull();
  for (const heading of ['Cards', 'Loans']) {
    expect(screen.getByRole('radio', {name: heading})).toBeTruthy();
  }
  // Anindita's Friends is a people's heading: a card is not offered it until a heading holds both.
  expect(screen.queryByRole('radio', {name: 'Friends'})).toBeNull();
  await fireEvent.press(screen.getByTestId('is-person'));
  expect(screen.getByRole('radio', {name: 'Friends'})).toBeTruthy();
  await fireEvent.press(screen.getByTestId('is-person'));
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderOwed), 'HDFC Regalia');
  await fireEvent.press(screen.getByRole('radio', {name: 'Cards'}));
  await fireEvent.press(screen.getByTestId('has-balance'));
  expect(screen.getByRole('radio', {name: 'I owe', checked: true})).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(en.accounts.balanceTodayLabel), '12400');
  await add();
  const regalia = await named('HDFC Regalia');
  expect(regalia).toMatchObject({type: 'card', kind: ''});
  expect((await getAccountById(regalia?.id ?? ''))?.openingBalance).toBe(-12_400);
});

it('owed and not paid with is a loan under the owner’s heading; owed to me is above zero', async () => {
  await show({accountClass: 'card'});
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderOwed), 'Sayan');
  // A13: Friends is the people's word; the owner may still type it as the account's own heading.
  await fireEvent.press(screen.getByTestId('heading-new'));
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.groupPlaceholder), 'Friends');
  await fireEvent.press(screen.getByTestId('pays-with'));
  await fireEvent.press(screen.getByTestId('has-balance'));
  await fireEvent.press(screen.getByRole('radio', {name: 'Owed to me'}));
  await fireEvent.changeText(screen.getByLabelText(en.accounts.balanceTodayLabel), '10000');
  await add();
  const sayan = await named('Sayan');
  expect(sayan).toMatchObject({type: 'loan', kind: 'Friends'});
  expect((await getAccountById(sayan?.id ?? ''))?.openingBalance).toBe(10_000);
});

it('Loans turns I pay with this off, says it makes a loan, and offers a repayment (A11, A12 / D-O W3)', async () => {
  StorageService.setNumber('hint_seen_accounts.paysHintOwed', 0); // earlier suites' views fold it
  await show({side: 'owed'});
  expect(screen.getByText(en.accounts.paysHintOwed)).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderOwed), 'Car loan');
  await fireEvent.press(screen.getByRole('radio', {name: 'Loans'}));
  expect(screen.getByTestId('pays-with').props['accessibilityState']).toEqual(
    expect.objectContaining({checked: false}),
  );
  expect(screen.queryByText(en.accounts.repayOften)).toBeNull();
  await fireEvent.changeText(screen.getByLabelText(en.accounts.repayLabel), '12000');
  expect(screen.getByText(en.accounts.repayOften)).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', {name: en.accounts.everyTwoWeeks}));
  expect(screen.getByRole('radio', {name: en.accounts.everyTwoWeeks, checked: true})).toBeTruthy();
  expect(screen.getByText(en.accounts.repayNext)).toBeTruthy();
  await add();
  expect(await named('Car loan')).toMatchObject({type: 'loan'});
});

it('a person and a held account offer no repayment', async () => {
  await show({side: 'held'});
  expect(screen.queryByTestId('repayment')).toBeNull();
});

it('"A person" on Owed is a name and a heading only: a debtor, no row; balance, priced and pays-with are gone', async () => {
  await show({side: 'owed'});
  await fireEvent.press(screen.getByTestId('is-person'));
  // A13: the form is about a person now.
  expect(screen.getByText(en.accounts.addPersonTitle)).toBeTruthy();
  expect(screen.queryByText(en.accounts.addTitle)).toBeNull();
  expect(screen.queryByTestId('has-balance')).toBeNull();
  expect(screen.queryByLabelText(/^Balance/)).toBeNull();
  expect(screen.queryByTestId('pays-with')).toBeNull();
  expect(screen.queryByTestId('priced')).toBeNull();
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.personNamePlaceholder), 'Sayan');
  await fireEvent.press(screen.getByRole('radio', {name: 'Friends'}));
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
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderHeld), ' hdfc ');
  await add();
  expect(dialogsSaid()).toEqual([`error: ${en.accounts.nameTaken}`]);
  expect(goBack).not.toHaveBeenCalled();
});

// P5-A2: priced is fixed once made, so creating says its line in full every time; editing folds it after three views.
it('the priced line is always in full when adding, and behind an (i) on an edit after three views', async () => {
  StorageService.setNumber('hint_seen_accounts.pricedHint', 3);
  await show({side: 'held'});
  expect(screen.getByText(en.accounts.pricedHint)).toBeTruthy();
  await show({accountId: seed.fund});
  expect(screen.queryByText(en.accounts.pricedHint)).toBeNull();
});

it('an edit sends only what changed, and priced cannot be changed', async () => {
  await show({accountId: seed.fund});
  expect(screen.getByText('Edit account')).toBeTruthy();
  // A10: a fixed mark is a line with its reason, not a switch that does nothing.
  expect(screen.queryByTestId('priced')).toBeNull();
  expect(screen.queryByRole('switch', {name: /^Worth comes from a market price/})).toBeNull();
  expect(screen.getByText(en.accounts.pricedFixedYes)).toBeTruthy();
  expect(screen.getByTestId('priced-fixed').props['accessibilityState']).toEqual(
    expect.objectContaining({disabled: true}),
  );
  expect(screen.getByText(en.accounts.paysFixedPriced)).toBeTruthy();
  expect(screen.queryByTestId('pays-with')).toBeNull();
  // No stored type is owed and priced: the side stays Held.
  expect(screen.getByRole('radio', {name: 'Owed (Debts)'})).toBeDisabled();
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderHeld), 'Index fund 2');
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
  await fireEvent.press(screen.getByRole('radio', {name: 'Held (Money)'}));
  await settle();
  await fireEvent.press(screen.getByRole('button', {name: 'common.update'}));
  await settle();
  expect((await getAccountById(seed.card))?.openingBalance).toBe(-1500);
});

it('editing a card keeps what is owed as stored, and can close it', async () => {
  await show({accountId: seed.card});
  expect(screen.getByRole('radio', {name: 'Owed (Debts)', checked: true})).toBeTruthy();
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
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderOwed), 'QA Card');
  await fireEvent.press(screen.getByRole('radio', {name: 'Cards'}));
  await fireEvent.press(screen.getByTestId('has-balance'));
  const balance = screen.getByLabelText(en.accounts.balanceTodayLabel);
  // K1: what is owed has no sign, so the decimal pad, with Done on the keyboard's bar (iOS, IOS-5).
  expect(balance.props['keyboardType']).toBe('decimal-pad');
  expect(balance.props['inputAccessoryViewID']).toEqual(expect.any(String));
  expect(balance.props['returnKeyType']).toBe('done');
  // F95b: Add rides above the keyboard in FormScroll's pinned footer (it was an inset on the page).
  expect(screen.getByTestId('form-footer')).toContainElement(screen.getByRole('button', {name: 'Add'}));
  await fireEvent.changeText(balance, '-5000');
  await add();
  expect((await getAccountById((await named('QA Card'))?.id ?? ''))?.openingBalance).toBe(-5_000);
});

describe('Phase 5 (A10, A18, K1)', () => {
  it('a bank is not priced, fixed on Edit; the default account always pays', async () => {
    await show({accountId: seed.bank});
    expect(screen.getByText(en.accounts.pricedFixedNo)).toBeTruthy();
    expect(screen.getByTestId('pays-with')).toBeTruthy(); // a bank's pays mark can still change
    await show({accountId: seed.cash});
    expect(screen.getByText(en.accounts.paysFixedDefault)).toBeTruthy();
    expect(screen.queryByTestId('pays-with')).toBeNull();
  });

  it('the name example follows the side, and the opening line says what the balance is', async () => {
    StorageService.setNumber('hint_seen_accounts.openingBalanceSentence', 0); // earlier tests' views fold it
    await show({side: 'held'});
    expect(screen.getByPlaceholderText(en.accounts.namePlaceholderHeld)).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', {name: 'Owed (Debts)'}));
    expect(screen.getByPlaceholderText(en.accounts.namePlaceholderOwed)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('has-balance'));
    expect(screen.getByText(en.accounts.openingBalanceSentence)).toBeTruthy();
  });

  it('a held balance takes a minus on a keyboard that has one', async () => {
    await show({side: 'held'});
    await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderHeld), 'Overdraft');
    await fireEvent.press(screen.getByRole('radio', {name: 'Bank'}));
    await fireEvent.press(screen.getByTestId('has-balance'));
    const balance = screen.getByLabelText(en.accounts.balanceTodayLabel);
    expect(balance.props['keyboardType']).toBe('numbers-and-punctuation'); // jest runs as iOS
    await fireEvent.changeText(balance, '-700');
    await add();
    expect((await getAccountById((await named('Overdraft'))?.id ?? ''))?.openingBalance).toBe(-700);
  });
});

/** Owner A3 (manual-2026-12 F163 part 2): a new balance is today's, and its field says so. */
it('labels a new opening balance "Balance today"', async () => {
  await show({side: 'held'});
  await fireEvent.press(screen.getByTestId('has-balance'));
  expect(screen.getByLabelText('Balance today')).toBeTruthy();
});

/** manual-2026-12 F123 (B04): Add was off with nothing said; the name is checked as it is saved. */
it('says why Add is off when a person name is only spaces', async () => {
  await show({side: 'owed'});
  await fireEvent.press(screen.getByTestId('is-person'));
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.personNamePlaceholder), '   ');
  expect(screen.getByText('Name must be at least 3 characters long.')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Add'}).props['accessibilityState']).toMatchObject({disabled: true});
});

/** manual-2026-12 F142 (B21): a repayment of 0 turned Add off with nothing said. */
it('says the repayment must be more than zero', async () => {
  await show({side: 'owed'});
  await fireEvent.changeText(screen.getByPlaceholderText(en.accounts.namePlaceholderOwed), 'Test loan2');
  await fireEvent.press(screen.getByRole('radio', {name: 'Loans'}));
  await fireEvent.changeText(screen.getByLabelText(en.accounts.repayLabel), '0');
  expect(screen.getByText('Amount must be at least 0.01.')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Add'}).props['accessibilityState']).toMatchObject({disabled: true});
});

/** manual-2026-12 F95b (I-098): Add sat at the foot of the scroll, under the keyboard while typing. */
it('lays the form out in FormScroll with Add pinned above the keyboard', async () => {
  await show({side: 'held'});
  expect(screen.getByTestId('form-footer')).toContainElement(screen.getByRole('button', {name: 'Add'}));
});

/** manual-2026-12 F116 (A-052): at text size 2.0 the date beside the balance cut its year ("7 Dec 202"). */
it('stacks the balance date under the balance at large text', async () => {
  mockWindow.fontScale = 2;
  await show({side: 'held'});
  await fireEvent.press(screen.getByTestId('has-balance'));
  expect(screen.getByTestId('balance-row')).toHaveStyle({flexDirection: 'column'});
});
