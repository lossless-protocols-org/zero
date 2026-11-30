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
import {formatDate} from '../../../../../src/domain/dates';
import type {IsoDay} from '../../../../../src/domain/types';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';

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
  });
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const figure = (label: string) =>
  screen.getByLabelText(new RegExp(`^${label}, `)).props['accessibilityLabel'] as string; // a FigureLine's label is "label, figure"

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
  expect(within(top).getByText('₹12,450')).toBeTruthy();
  expect(figure('Held')).toBe('Held, ₹11,950');
  expect(figure('Owed')).toBe('Owed, ₹500');
  expect(within(top).getByText('you owe ₹1,500 · owed to you ₹2,000')).toBeTruthy();
  expect(figure('Everything above zero')).toBe('Everything above zero, ₹14,200');
  expect(figure('Everything below zero')).toBe('Everything below zero, −₹1,750');
  expect(within(top).getByText(/^Index fund: value as checked .*, no entries since\.$/)).toBeTruthy();

  const why = screen.getByTestId('why-changed');
  expect(within(why).getByLabelText(/^On .*, ₹12,500$/)).toBeTruthy();
  expect(figure('Money in')).toBe('Money in, ₹0');
  expect(figure('Spent')).toBe('Spent, −₹250');
  expect(figure('Value change')).toBe('Value change, +₹200');
  expect(within(why).getByText('Index fund +₹200')).toBeTruthy();
  expect(figure('Unexplained')).toBe('Unexplained, ₹0');
  expect(within(why).getByText('gaps found, either way: ₹0')).toBeTruthy();
  expect(figure('Change')).toBe('Change, −₹50');
  expect(figure('Today')).toBe('Today, ₹12,450');
  expect(screen.getByText(/^1 move between your own accounts this month, ₹2,000 in all/)).toBeTruthy();
});
