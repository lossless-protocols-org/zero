/**
 * Net worth (board a-networth): today's figure, Held and Owed (people are
 * owed-side accounts) with what you owe and what is owed to you, the two
 * parts of everything (thesis S5), the priced accounts' last count (S7);
 * then why it changed this month (Result 4) with each priced account's value
 * change and gross Unexplained (S4, S6), and the month's moves in one
 * sentence. Real LokiJS database.
 */
import React from 'react';
import {act, screen, within} from '@testing-library/react-native';
import en from '../../../../../src/i18n/locales/en.json';
import {NetWorthScreen} from '../../../../../src/features/accounts/screens/NetWorthScreen';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import {createDebt} from '../../../../../src/data/services/debtService';
import {formatDate, shiftIsoDay} from '../../../../../src/domain/dates';
import {createAccount} from '../../../../../src/data/services/accountService';
import {createTransfer} from '../../../../../src/data/services/transferService';
import type {IsoDay} from '../../../../../src/domain/types';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const ACCOUNTS_ENGLISH = Object.fromEntries(
  Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text]),
);

let seed: AccountsSeed;
const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD
beforeEach(async () => {
  seed = await seedAccounts(); // Cash 0, HDFC 5,000, Amex owing 1,500, Index fund 9,000
  setMockTranslations({
    ...ACCOUNTS_ENGLISH,
    // The mock does not choose a plural form; the month here has one move.
    'accounts.movesSentence': en.accounts.movesSentence_one,
    'accounts.movesShort': en.accounts.movesShort_one,
  });
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const figure = (label: string) =>
  screen.getByLabelText(new RegExp(`^${label}, `)).props['accessibilityLabel'] as string; // a FigureLine's label is "label, figure"

// Ruling A7: an opening balance is not a check. A fund opened with a balance on a day, and never
// checked since, says it was never checked, as Money and its own screen do, not "checked <that day>".
it('says a priced account with only its opening balance was never checked (A7)', async () => {
  await createAccount(seed.userId, {
    name: 'Gold',
    type: 'investment',
    openingBalance: 4000,
    openingDate: shiftIsoDay(today, -3),
    icon: 'coins',
    color: '#aa8800',
  });
  await renderInApp(<NetWorthScreen />);
  await settle();
  await settle();
  const top = screen.getByTestId('net-worth');
  expect(within(top).getByText(/^(Index fund and )?Gold: never checked\.$/)).toBeTruthy();
  expect(within(top).queryByText(/value as checked/)).toBeNull();
});

it('adds up today, with both parts, people on the owed side, and why it changed this month', async () => {
  await services.createExpense(seed.userId, 'Lunch', 250, '', seed.snacks, `${today}T08:00:00`);
  const yuva = await services.createDebtor('Yuva', seed.userId, null, 'Friends', null);
  await createDebt(seed.userId, 2000, '', yuva, `${today}T09:00:00`, 'Lend', {accountId: seed.bank});
  await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9200, date: today, note: ''});
  await renderInApp(<NetWorthScreen />);
  await settle();
  await settle();

  const top = screen.getByTestId('net-worth');
  // Cash −250, HDFC 3,000, Index fund 9,200, Amex −1,500, Yuva +2,000.
  // The hero and the subtraction's last line (P5-N1).
  expect(within(top).getAllByText('₹12,450')).toHaveLength(2);
  // P5-N1: the S5 parts of everything are the SummaryFigure's companion, on one line (D19).
  expect(within(top).getByText('Above zero ₹14,200 · below zero −\u2060₹1,750')).toBeTruthy();
  expect(screen.queryByLabelText(/^Everything above zero, /)).toBeNull();
  expect(figure('Held')).toBe('Held, ₹11,950');
  // NEW-2 (thesis S5): Held is a sum of balances, so its two parts sit under it.
  expect(within(top).getByText('Above zero ₹12,200 · below zero −\u2060₹250')).toBeTruthy();
  // N1, ruling D-B: Owed is shown sign-turned, so Held − Owed = Net worth (11,950 − (−500) = 12,450),
  // as on Debts. People owe you more (2,000) than you owe (1,500), so Owed reads below zero.
  // Phase 7 (D-J, D-B): the word follows the sign as on Debts: "Owed to you, net", the figure positive.
  expect(figure('Owed to you, net')).toBe('Owed to you, net, ₹500');
  expect(screen.queryByLabelText(/^You owe, net, /)).toBeNull();
  expect(within(top).getByText('you owe ₹1,500 · owed to you ₹2,000')).toBeTruthy();
  // P5-N1: a three-line subtraction under the rule, Held − Owed = Net worth.
  expect(figure('Net worth')).toBe('Net worth, ₹12,450');
  // The caption turns with the word, so the sum still holds visibly: Held + Owed to you = 11,950 + 500.
  expect(within(top).getByText('Held + Owed to you')).toBeTruthy();
  expect(within(top).queryByText('Held − You owe')).toBeNull();
  expect(within(top).getByText(/^Index fund: value as checked .*, no entries since\.$/)).toBeTruthy();

  const why = screen.getByTestId('why-changed');
  expect(within(why).getByLabelText(/^On .*, ₹12,500$/)).toBeTruthy();
  expect(figure('Money in')).toBe('Money in, ₹0');
  expect(figure('Spent')).toBe('Spent, −\u2060₹250');
  expect(figure('Value change')).toBe('Value change, +\u2060₹200');
  expect(within(why).getByText('Index fund +\u2060₹200')).toBeTruthy();
  // P5-L1 (D-J, D-D): no check found a gap, so no "Check gap ₹0" row and no gaps-found note (the term is 0).
  expect(screen.queryByLabelText(/^Check gap, /)).toBeNull();
  expect(within(why).queryByText(/^gaps found/)).toBeNull();
  expect(figure('Change')).toBe('Change, −\u2060₹50');
  expect(figure('Today')).toBe('Today, ₹12,450');
  // P5-N1: the moves are one short line; the long sentence teaches (HintDisclosure, first views).
  expect(screen.getByText('1 move · ₹2,000 · no effect on net worth')).toBeTruthy();
  expect(screen.getByText(/^1 move between your own accounts this month, ₹2,000 in all/)).toBeTruthy();
});

it('when you owe more than you are owed, Owed reads above zero and Held − Owed is net worth (N1, D-B)', async () => {
  const yuva = await services.createDebtor('Yuva', seed.userId, null, 'Friends', null);
  await createDebt(seed.userId, 400, '', yuva, `${today}T09:00:00`, 'Borrow', {accountId: seed.bank});
  await renderInApp(<NetWorthScreen />);
  await settle();
  await settle();

  const top = screen.getByTestId('net-worth');
  // Cash 0, HDFC 5,400, Index fund 9,000: Held 14,400. Amex −1,500 and Yuva −400: you owe 1,900.
  expect(figure('Held')).toBe('Held, ₹14,400');
  expect(within(top).getByText('Nothing here is below zero.')).toBeTruthy();
  expect(figure('You owe, net')).toBe('You owe, net, ₹1,900');
  expect(figure('Net worth')).toBe('Net worth, ₹12,500');
  expect(within(top).getAllByText('₹12,500')).toHaveLength(2);
});

// NW-010 (manual-2026-12): with nothing below zero anywhere, "Nothing here is below zero." was said
// under the figure and again under Held. Held's line is left out when it says what the head says.
it('says "Nothing here is below zero." once when nothing anywhere is below zero', async () => {
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.card,
    amount: 1500,
    date: today,
    note: '',
  });
  await renderInApp(<NetWorthScreen />);
  await settle();
  await settle();
  const top = screen.getByTestId('net-worth');
  expect(figure('Held')).toBe('Held, ₹12,500');
  expect(within(top).getAllByText('Nothing here is below zero.')).toHaveLength(1);
});

it('a month with no moves says nothing about moves (N3: a hint only in its state)', async () => {
  await services.createExpense(seed.userId, 'Lunch', 250, '', seed.snacks, `${today}T08:00:00`);
  await renderInApp(<NetWorthScreen />);
  await settle();
  await settle();
  expect(screen.getByTestId('why-changed')).toBeTruthy();
  expect(screen.queryByText(/no effect on net worth/)).toBeNull();
  expect(screen.queryByText(/between your own accounts/)).toBeNull();
});

// P5-L1 (D-J): a check that found a gap shows it, as "Check gap", with the gaps found beside it.
it('a gap a check found reads "Check gap" in why it changed, with the gaps found', async () => {
  // HDFC holds 5,000 by its entries; the count says 4,800: a gap of −200.
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4800, date: today, note: ''});
  await renderInApp(<NetWorthScreen />);
  await settle();
  await settle();
  const why = screen.getByTestId('why-changed');
  expect(figure('Check gap')).toBe('Check gap, −\u2060₹200');
  expect(within(why).getByText('gaps found, either way: ₹200')).toBeTruthy();
});

// P5-N2 (design audit 2026-12): with nothing to add up, Net worth drew sixteen ₹0 figures.
describe('P5-N2: nothing to add up yet', () => {
  const freshUser = async () => {
    await services.deleteAllData();
    store.dispatch(resetSession());
    const userId = await services.createUser('Ravi', '');
    await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
    await store.dispatch(fetchUserData());
    await store.dispatch(fetchCurrency());
    return userId;
  };

  // Device pass 2026-12-05: a new user's Cash at 0 is an account, as Money lists it ("Cash $0",
  // "Net worth $0"). Net worth said "Add an account" beside it; it now draws the same zero.
  it('a new user with only the default Cash at zero sees net worth, as Money shows it', async () => {
    await freshUser();
    await renderInApp(<NetWorthScreen />);
    await settle();
    await settle();
    expect(screen.queryByTestId('empty-state')).toBeNull();
    expect(screen.queryByText('Add an account to see your net worth')).toBeNull();
    expect(screen.getByTestId('net-worth')).toBeTruthy();
    // B159 (N-04): at exactly zero no direction is said, as Money says it: "Nothing owed, net".
    expect(figure(en.accounts.nothingOwedNet)).toMatch(/₹0$/);
    expect(screen.queryByLabelText(new RegExp(`^${en.accounts.youOweNet}, `))).toBeNull();
  });

  it('a person but no account still has a net worth (what is owed), so the card stays', async () => {
    const userId = await freshUser();
    const yuva = await services.createDebtor('Yuva', userId, null, 'Friends', null);
    await createDebt(userId, 700, '', yuva, `${today}T09:00:00`, 'Lend');
    await renderInApp(<NetWorthScreen />);
    await settle();
    await settle();
    expect(screen.queryByTestId('empty-state')).toBeNull();
    expect(screen.getByTestId('net-worth')).toBeTruthy();
  });
});
