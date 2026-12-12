/**
 * One line of an account's or a person's entries. D6 (design audit 2026-12,
 * B3): on a person's list a row said "From SBI" / "To SBI" with "Move", and
 * never whether you lent or borrowed. It now reads "You lent ₹X · from SBI"
 * or "You borrowed ₹X · to SBI", a settlement reads "Settled up ₹X" (not who
 * paid: a let-go row looks the same), and with no accounts to name (Free) the
 * title stops at the amount. D1: a count on a card prints its minus as U+2212.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import en from '../../../../src/i18n/locales/en.json';
import {AccountEntryRow} from '../../../../src/ui/molecules/AccountEntryRow';
import type {AccountEntry} from '../../../../src/data/services/netWorthService';
import {SETTLEMENT_DESCRIPTION} from '../../../../src/i18n/displayNames';
import {setMockTranslations} from '../../../harness/mocks/reactI18next';
import {renderWithTheme} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({
  useFormatAmount: () => (n: number) => `₹${n.toLocaleString('en-IN')}`,
}));
jest.mock('../../../../src/ui/atoms/SwipeableRow', () => {
  const {createElement} = require('react');
  const {View} = require('react-native');
  return {SwipeableRow: (props: {children: unknown}) => createElement(View, null, props.children)};
});

const english = (section: 'accounts' | 'debts') =>
  Object.fromEntries(Object.entries(en[section]).map(([key, text]) => [`${section}.${key}`, text]));
beforeEach(() => setMockTranslations({...english('accounts'), ...english('debts')}));
afterEach(() => setMockTranslations({}));

const entry = (over: Partial<AccountEntry>): AccountEntry => ({
  kind: 'personIn',
  id: 'd1',
  date: '2026-12-01T10:00:00',
  amount: 2000,
  label: 'SBI',
  note: '',
  ...over,
});
const show = (row: AccountEntry, throughAccount = true) =>
  renderWithTheme(
    <AccountEntryRow entry={row} effect={row.amount} onPress={jest.fn()} throughAccount={throughAccount} />,
  );

it('a lend to a person says so, with the account it went from', async () => {
  await show(entry({}));
  expect(screen.getByText('You lent ₹2,000 · from SBI')).toBeTruthy();
  expect(screen.queryByText('From SBI')).toBeNull();
});

it('a borrow from a person says so, with the account it went to', async () => {
  await show(entry({kind: 'personOut', amount: -500, label: 'Cash', note: 'Lunch'}));
  expect(screen.getByText('You borrowed ₹500 · to Cash')).toBeTruthy();
  expect(screen.getByText('Lunch')).toBeTruthy();
});

it('a settlement reads "Settled up", not who paid', async () => {
  await show(entry({kind: 'personOut', amount: -1500, note: SETTLEMENT_DESCRIPTION}));
  expect(screen.getByText('Settled up ₹1,500')).toBeTruthy();
  expect(screen.queryByText(/borrowed/)).toBeNull();
});

it('with no accounts to name (Free), the title stops at the amount', async () => {
  await show(entry({}), false);
  expect(screen.getByText('You lent ₹2,000')).toBeTruthy();
  expect(screen.queryByText(/SBI/)).toBeNull();
});

it('D1: a count on a card below zero prints a true minus (U+2212), never an ASCII hyphen', async () => {
  await renderWithTheme(
    <AccountEntryRow entry={entry({kind: 'checkpoint', amount: -77200, label: ''})} effect={0} onPress={jest.fn()} />,
  );
  expect(screen.getByText('Checked: −\u2060₹77,200')).toBeTruthy();
});

it('D1, D-B: on a card a count reads what you owed, positive, never a minus', async () => {
  await renderWithTheme(
    <AccountEntryRow
      entry={entry({kind: 'checkpoint', amount: -77200, label: ''})}
      effect={0}
      onPress={jest.fn()}
      owedTerms
    />,
  );
  expect(screen.getByText('Checked: you owed ₹77,200')).toBeTruthy();
  expect(screen.queryByText(/−/)).toBeNull();
});
