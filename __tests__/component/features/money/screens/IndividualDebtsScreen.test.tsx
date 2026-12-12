/**
 * The person screen without Pro. D7 (design audit 2026-12, B3): Free had its
 * own 2.8 layout (Borrowed/Lent tiles and tabs, 32 dp circles); it is now
 * the same screen as Pro's, built from the same parts (AccountHead,
 * AccountDetailList): the balance with its word, Settle up filled, no Move,
 * the month so far, and every row by day. D6 words on the rows ("You lent
 * ₹X"; Free names no account); a settlement is not edited, only deleted
 * (D-M confirm when let go). The rows open Free's own debt form. Replaces the
 * D3 tile/tab cases (the tiles are retired with D7). Real English, real
 * LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import i18next from 'i18next';
import en from '../../../../../src/i18n/locales/en.json';
import {IndividualDebtsScreen} from '../../../../../src/features/money/screens/IndividualDebtsScreen';
import {settlePerson} from '../../../../../src/data/services/settleService';
import {SETTLEMENT_DESCRIPTION} from '../../../../../src/i18n/displayNames';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {formatDate} from '../../../../../src/domain/dates';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';

const mockI18n = i18next.createInstance();
jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: mockI18n.t.bind(mockI18n), i18n: mockI18n}),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/ui/hooks/useFormatAmount', () => ({
  useFormatAmount: () => (n: number) => (n < 0 ? `−₹${-n}` : `₹${n}`),
}));
// The swipe needs the gesture runtime; the row's own label and contents are what is checked.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {createElement} = require('react');
  const {View} = require('react-native');
  return {
    SwipeableRow: (props: {children: unknown}) => createElement(View, null, props.children),
  };
});
const mockRoute = {params: {debtorId: ''}};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => mockRoute,
}));

let userId = '';
const today = formatDate(undefined);
let gifts = '';

beforeAll(async () => {
  await mockI18n.init({lng: 'en', resources: {en: {translation: en}}, interpolation: {escapeValue: false}});
});

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Asha', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  gifts = await services.createCategory('Gifts', userId, 'gift', '#111111', 'expense');
  mockRoute.params.debtorId = await services.createDebtor('Anindita', userId, 'user', 'Friends', '#222222');
  await store.dispatch(fetchUserData());
  resetDialogs();
  jest.mocked(navigate).mockClear();
});

const settle = (way: 'paidBack' | 'letGo', amount: number) =>
  settlePerson(userId, {
    debtorId: mockRoute.params.debtorId,
    amount,
    date: `${today}T12:00:00`,
    way,
    categoryId: way === 'letGo' ? gifts : undefined,
    accountId: null,
    description: SETTLEMENT_DESCRIPTION,
    title: 'Anindita',
  });

const show = async () => {
  await renderInApp(<IndividualDebtsScreen />);
  await act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
  await act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
};
const debt = (amount: number, words: string, type: 'Lend' | 'Borrow', hour = 10) =>
  services.createDebt(userId, amount, words, mockRoute.params.debtorId, `${today}T${hour}:00:00`, type);

it('one screen with Pro’s: the balance with its word, Settle up, no Move, and rows that say what happened', async () => {
  const trip = await debt(2000, 'Trip', 'Lend');
  await debt(500, '', 'Borrow', 11);
  await show();
  const top = screen.getByTestId('account-balance');
  expect(within(top).getByText(/^Owes you · today, /)).toBeTruthy();
  expect(within(top).getByText('₹1500')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Settle up'})).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Move'})).toBeNull();
  expect(screen.queryByRole('tab')).toBeNull();
  // D6 words; Free names no account.
  expect(screen.getByText('You lent ₹2000')).toBeTruthy();
  expect(screen.getByText('Trip')).toBeTruthy();
  expect(screen.getByText('You borrowed ₹500')).toBeTruthy();
  // The month so far, as Pro's.
  expect(screen.getByLabelText('Moves (net), +\u2060₹1500')).toBeTruthy();
  // A person has only moves: no Money in, Spent or Unexplained row (always ₹0; "Unexplained" is Pro's word).
  expect(screen.queryByLabelText(/^(Money in|Spent|Check gap), /)).toBeNull();
  // Free edits a row on its own debt form.
  await fireEvent.press(screen.getByText('You lent ₹2000'));
  expect(navigate).toHaveBeenLastCalledWith('UpdateDebtScreen', {debtId: trip});
  await fireEvent.press(screen.getByRole('button', {name: 'Settle up'}));
  expect(navigate).toHaveBeenLastCalledWith('SettleScreen', {debtorId: mockRoute.params.debtorId});
});

it('what you owe reads "You owe" with the amount positive', async () => {
  await debt(500, 'Lunch', 'Borrow');
  await show();
  const top = screen.getByTestId('account-balance');
  expect(within(top).getByText(/^You owe · today, /)).toBeTruthy();
  expect(within(top).getByText('₹500')).toBeTruthy();
});

it('a settlement is not edited: a tap asks to delete it; a let-go one names its expense', async () => {
  await debt(10_000, 'Rent share', 'Lend');
  await settle('paidBack', 4000);
  await settle('letGo', 2000);
  await show();
  expect(screen.getByText('Settled up ₹4000')).toBeTruthy();
  answerNextDialog(false);
  await fireEvent.press(screen.getByText('Settled up ₹4000'));
  await act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
  expect(navigate).not.toHaveBeenCalledWith('UpdateDebtScreen', expect.anything());
  expect(dialogsSaid()).toEqual([expect.stringMatching(/^warning: A settlement is not edited\./)]);
  resetDialogs();
  answerNextDialog(false);
  await fireEvent.press(screen.getByText('Settled up ₹2000'));
  await act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
  expect(dialogsSaid()).toEqual([expect.stringMatching(/^warning: This also deletes “Anindita”/)]);
});

it('D16, a quiet month: a person reads in person words, never account or spending words', async () => {
  // Device pass 2026-12-05 (iOS Free 47/48): the all-nil line and the empty list fell back to the
  // account wording ("No money in, spending, moves or gaps", "Nothing on this account this month").
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const earlier = m === 1 ? `${y - 1}-12-10` : `${y}-${String(m - 1).padStart(2, '0')}-10`;
  await services.createDebt(userId, 900, 'Trip', mockRoute.params.debtorId, `${earlier}T10:00:00`, 'Lend');
  await show();
  expect(screen.getByText('No moves with this person this month')).toBeTruthy();
  // F158 (S5b): one empty message, the quiet line; the second "Nothing with this person" is gone.
  expect(screen.queryByText('Nothing with this person this month')).toBeNull();
  expect(screen.queryByText(/account|spending/i)).toBeNull();
});

it('nothing between you: the words alone, and no Settle up (D21)', async () => {
  await debt(800, 'Cab', 'Lend');
  await settle('paidBack', 800);
  await show();
  expect(within(screen.getByTestId('account-balance')).getByText('Nothing between you')).toBeTruthy();
  expect(screen.queryByRole('button', {name: 'Settle up'})).toBeNull();
});

it('M2: editing and deleting the person are 48 dp icon buttons with their names', async () => {
  await show();
  await fireEvent.press(screen.getByRole('button', {name: 'Edit person'}));
  expect(navigate).toHaveBeenLastCalledWith('UpdateDebtorScreen', {debtorId: mockRoute.params.debtorId});
  expect(screen.getByRole('button', {name: 'Delete person'})).toBeTruthy();
});
