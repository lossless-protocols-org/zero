/**
 * Check balance and Update value (boards a-count, a-value): what zero says
 * from the entries, what the owner counts at the end of a day, and the gap
 * in words, kept as Unexplained or, on a priced account, as value change
 * (thesis Rule 3); never added to Spent or Money in. The entries are never
 * changed. Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import en from '../../../../../src/i18n/locales/en.json';
import {database} from '../../../../../src/data/database/database';
import {createAccount} from '../../../../../src/data/services/accountService';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import {getAccountBalance, getAccountCounts} from '../../../../../src/data/services/netWorthService';
import {ReconcileScreen} from '../../../../../src/features/accounts/screens/ReconcileScreen';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {renderInApp} from '../../../../harness/render';

let mockAccountId = '';
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: {accountId: mockAccountId}}),
}));

// The day "At the end of" is set to: a stand-in for the native wheel, which a test cannot turn.
let mockPickDay = '';
jest.mock('../../../../../src/ui/atoms/DatePicker', () => {
  const {Pressable, Text} = require('react-native');
  return {
    DatePicker: ({setCreatedAt}: {setCreatedAt: (value: string) => void}) => (
      <Pressable accessibilityRole="button" onPress={() => setCreatedAt(`${mockPickDay}T09:00:00`)}>
        <Text>Pick the day</Text>
      </Pressable>
    ),
  };
});

const ACCOUNTS_ENGLISH = Object.fromEntries(
  Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text]),
);

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts(); // HDFC 5,000, Amex owing 1,500, Index fund 9,000
  jest.mocked(goBack).mockClear();
  setMockTranslations(ACCOUNTS_ENGLISH);
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async (accountId: string) => {
  mockAccountId = accountId;
  await renderInApp(<ReconcileScreen />);
  await settle();
  await settle();
};
const count = async (typed: string) => {
  await fireEvent.changeText(screen.getByPlaceholderText('0'), typed);
  await settle();
};
const checkpoints = async () =>
  (await database.get('checkpoints').query().unsafeFetchRaw()) as Array<Record<string, unknown>>;

it('says what zero says before anything is typed; a count below it is kept as Unexplained', async () => {
  await show(seed.bank);
  expect(screen.getByText('Check balance')).toBeTruthy();
  expect(screen.getByText('Never checked')).toBeTruthy();
  expect(screen.getByText('zero says, from your entries')).toBeTruthy();
  expect(screen.getByText('₹5,000')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Save'})).toBeDisabled();
  await count('4862');
  const gap = screen.getByTestId('count-gap');
  expect(within(gap).getByText('₹138 less than the record')).toBeTruthy();
  expect(
    within(gap).getByText(
      /^zero keeps it as Unexplained −₹138, dated .*\. It is not added to Spent, and your balance becomes ₹4,862\.$/,
    ),
  ).toBeTruthy();
  expect(within(gap).getByText(/^Remember what it was\? Add it as a transaction dated on or before /)).toBeTruthy();
  expect(screen.getByText(/^On a priced account/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  expect(await checkpoints()).toEqual([
    expect.objectContaining({account_id: seed.bank, balance: 4862, gap: -138, kind: 'adjustment'}),
  ]);
  expect(goBack).toHaveBeenCalled();
});

it('a count that matches says so', async () => {
  await show(seed.bank);
  await count('5000');
  expect(within(screen.getByTestId('count-gap')).getByText('It matches the record')).toBeTruthy();
});

it('a priced account is Update value, and its gap is value change, not Money in', async () => {
  await show(seed.fund);
  expect(screen.getByText('Update value')).toBeTruthy();
  expect(screen.getByText('Priced · never checked')).toBeTruthy();
  expect(screen.getByText('zero says, from your last value and entries since')).toBeTruthy();
  expect(screen.getByText('What it is worth now')).toBeTruthy();
  await count('9095');
  const gap = screen.getByTestId('count-gap');
  expect(within(gap).getByText('₹95 more than the record')).toBeTruthy();
  expect(
    within(gap).getByText(
      /^zero keeps it as value change \+₹95, dated .*\. It is not Money in\. Net worth rises by ₹95\.$/,
    ),
  ).toBeTruthy();
  expect(within(gap).getByText(/^Bought or sold units\?/)).toBeTruthy();
  expect(screen.queryByText(/^On a priced account/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  expect(await checkpoints()).toEqual([expect.objectContaining({gap: 95, kind: 'revaluation'})]);
});

it('a card takes what is owed as the statement prints it: no minus sign to type', async () => {
  await show(seed.card);
  expect(screen.getByText('Check what you owe')).toBeTruthy();
  expect(screen.getByText('You owe ₹1,500')).toBeTruthy();
  await count('1800');
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  // Stored as the card's balance: below zero, 300 further than the entries give.
  expect(await checkpoints()).toEqual([expect.objectContaining({account_id: seed.card, balance: -1800, gap: -300})]);
});

it('a count that becomes the starting count says so, and keeps nothing as Unexplained (audit M3)', async () => {
  const savings = await createAccount(seed.userId, {
    name: 'Savings',
    type: 'bank',
    openingBalance: 5000,
    openingDate: todayIsoDay(),
    icon: 'landmark',
    color: '#224466',
  });
  await show(savings);
  await count('4800');
  const gap = screen.getByTestId('count-gap');
  expect(within(gap).getByText('₹200 less than the record')).toBeTruthy();
  expect(within(gap).getByText(/^This becomes the starting count\. .*your balance becomes ₹4,800\./)).toBeTruthy();
  expect(within(gap).queryByText(/Unexplained −/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  expect(await checkpoints()).toEqual([expect.objectContaining({account_id: savings, balance: 4800, gap: 0})]);
});

// iOS walk 2026-11-29 (IOS-4), the walk's own figures: QA Savings has ₹10,000 as of a day, and a
// count of ₹9,500 is dated five days before it. By hand: no entries, so the record says ₹10,000 on
// the earlier day, the count is ₹500 less. It becomes the starting count (no gap of its own); the
// "as of" count still stands, so today's balance stays ₹10,000, and that count now finds
// 10,000 − 9,500 = +₹500 Unexplained. The sentence must say that, not "your balance becomes ₹9,500".
it('a count dated before the "as of" day says the "as of" balance still stands, and where the gap goes (IOS-4)', async () => {
  const asOf = shiftIsoDay(todayIsoDay(), -2);
  const savings = await createAccount(seed.userId, {
    name: 'QA Savings',
    type: 'bank',
    openingBalance: 10000,
    openingDate: asOf,
    icon: 'landmark',
    color: '#224466',
  });
  await show(savings);
  mockPickDay = shiftIsoDay(asOf, -5);
  await fireEvent.press(screen.getByRole('button', {name: 'Pick the day'}));
  await settle();
  await count('9500');
  const gap = screen.getByTestId('count-gap');
  expect(within(gap).getByText('₹500 less than the record')).toBeTruthy();
  const kept = within(gap).getByText(/^This becomes the starting count/);
  expect(kept.props['children']).toMatch(/still stands/);
  expect(kept.props['children']).toMatch(/does not change/);
  expect(kept.props['children']).toMatch(/\+₹500 as Unexplained/);
  expect(kept.props['children']).not.toMatch(/becomes ₹9,500/);
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  // What was said is what was saved.
  expect(await checkpoints()).toEqual([
    expect.objectContaining({account_id: savings, balance: 9500, gap: 0, date: mockPickDay}),
  ]);
  expect((await getAccountBalance(seed.userId, savings, todayIsoDay())).balance).toBe(10000);
  expect((await getAccountCounts(seed.userId, savings)).map(c => [c.date, c.gap])).toEqual([
    [mockPickDay, 0],
    [asOf, 500],
  ]);
});
