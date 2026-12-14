/**
 * "Got money back" (canvas 2026-11-21, board a-refund): the expense as its
 * row reads, "Amount back (up to …)", "Date (… or later)", "Back to" with
 * Pro, what changes once it is saved, and why it is not money in.
 * Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {RefundScreen} from '../../../../../src/features/spending/screens/RefundScreen';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {setStoredMonthStartDay} from '../../../../../src/pro/monthStart';
import {createRefund} from '../../../../../src/data/services/refundService';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
let mockExpenseId = '';
let mockRefundId: string | undefined;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: {expenseId: mockExpenseId, refundId: mockRefundId}}),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  // Zepto, 223, paid by card (the card owes 1,500 before it).
  mockExpenseId = await services.createExpense(seed.userId, 'Zepto', 223, '', seed.snacks, '2026-11-12T10:00:00', {
    accountId: seed.card,
  });
  setMockTranslations({
    'refund.amountUpTo': 'Amount back (up to {{amount}})',
    'refund.afterCategory': '{{category}} in {{month}} falls by {{amount}}.',
    'refund.afterAccountOwe': '{{account}}: you owe {{amount}}.',
  });
});
afterEach(async () => {
  mockRefundId = undefined;
  setMockTranslations({});
  await act(async () => resetEntitlement());
});

it('says how much can come back and, with Pro, what changes once it is saved', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  await renderInApp(<RefundScreen />);
  await waitFor(() => expect(screen.getByText('Amount back (up to ₹223)')).toBeTruthy());
  // P5-F3: "tied to" is no longer a line of its own; the hint teaches for the first three views.
  expect(screen.queryByText('refund.tiedTo')).toBeNull();
  expect(screen.getByText('refund.beforeRecord')).toBeTruthy();
  expect(screen.getByText('refund.backTo')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('refund.amountLabel'), '100');
  // The card owed 1,723 with Zepto on it; 100 back leaves 1,623 owed.
  await waitFor(() => expect(screen.getByText(/Snacks in .+ falls by ₹100\. Amex: you owe ₹1,623\./)).toBeTruthy());
  // P5-T6: the after box says what it is tied to to a screen reader.
  expect(screen.getByLabelText(/falls by ₹100\. Amex: you owe ₹1,623\. refund\.tiedTo$/)).toBeTruthy();
});

it('without Pro there is no account: no "Back to", and the after-line names the category only', async () => {
  await renderInApp(<RefundScreen />);
  await waitFor(() => expect(screen.getByText('Amount back (up to ₹223)')).toBeTruthy());
  expect(screen.queryByText('refund.backTo')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('refund.amountLabel'), '100');
  expect(screen.getByText(/^Snacks in .+ falls by ₹100\.$/)).toBeTruthy();
});

/**
 * G triage 2026-11-29 (Moto, REFUND_GOT_MONEY_BACK): 1,300 typed on a 1,200
 * expense, the field still focused (a hidden keyboard does not blur it on
 * Android): Save was disabled and no message said why. Too much is said as it
 * is typed, not only after the field loses focus.
 */
it('more than is left is said while the amount is still being typed, and Save stays off', async () => {
  setMockTranslations({
    'refund.amountUpTo': 'Amount back (up to {{amount}})',
    'refund.exceedsExpense': 'That is more than is left on this expense ({{amount}}).',
  });
  await renderInApp(<RefundScreen />);
  await waitFor(() => expect(screen.getByText('Amount back (up to ₹223)')).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText('refund.amountLabel'), '300');
  expect(screen.getByText('That is more than is left on this expense (₹223).')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'refund.save'})).toBeDisabled();
});

/**
 * Audit 2026-11-29 (low): the after-line names the category's month as the
 * user's months are cut. With months starting on the 20th, a refund falls in
 * the month "20 Nov – 19 Dec" (in the test locale "Nov 20 – Dec 19"), not a calendar month's name.
 */
it("with months starting on the 20th, the after-line names the refund's month by its days", async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  setStoredMonthStartDay(20);
  try {
    await renderInApp(<RefundScreen />);
    await waitFor(() => expect(screen.getByText('Amount back (up to ₹223)')).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText('refund.amountLabel'), '100');
    await waitFor(() =>
      expect(
        screen.getByText(/^Snacks in (20 \w+|\w+ 20),?( \d{4})? – (19 \w+|\w+ 19),?( \d{4})? falls by ₹100\./),
      ).toBeTruthy(),
    );
  } finally {
    setStoredMonthStartDay(1);
  }
});

/**
 * F2 (design audit 2026-12): 300 typed on a 223 expense showed "falls by ₹300"
 * under the error that says it cannot be saved. No preview for an amount that
 * cannot be saved.
 */
it('an amount above what is left shows the error and no "falls by" line', async () => {
  setMockTranslations({
    'refund.amountUpTo': 'Amount back (up to {{amount}})',
    'refund.afterCategory': '{{category}} in {{month}} falls by {{amount}}.',
    'refund.exceedsExpense': 'That is more than is left on this expense ({{amount}}).',
  });
  await renderInApp(<RefundScreen />);
  await waitFor(() => expect(screen.getByText('Amount back (up to ₹223)')).toBeTruthy());
  await fireEvent.changeText(screen.getByLabelText('refund.amountLabel'), '300');
  expect(screen.getByText('That is more than is left on this expense (₹223).')).toBeTruthy();
  expect(screen.queryByText(/falls by/)).toBeNull();
});

/**
 * F3 (design audit 2026-12; ZERO_2.8.md "amount prefilled with what is still
 * refundable"): a new refund starts at the remainder, exact.
 */
it('a new refund starts at what is still refundable', async () => {
  // 23.5 of the 223 already came back: 199.5 is left.
  await createRefund(mockExpenseId, {amount: 23.5, date: '2026-11-13T10:00:00', note: ''});
  await renderInApp(<RefundScreen />);
  await waitFor(() => expect(screen.getByLabelText('refund.amountLabel').props['value']).toBe('199.5'));
  expect(screen.getByText(/falls by ₹199\.50?\./)).toBeTruthy();
});

// C13, F48 (manual 2026-12): deleting a refund said "Deleted 'Zepto' (₹50)" as if the expense itself
// had gone. The strip names the money back and the entry it came back on.
it('deleting a refund names the money back, not the expense, in the undo strip', async () => {
  mockRefundId = await createRefund(mockExpenseId, {amount: 50, date: '2026-11-13', note: ''});
  setMockTranslations({
    'transaction.refundDeleted': "Deleted {{amount}} back on '{{title}}'",
    'transaction.undoDeletingRefund': "Undo deleting {{amount}} back on '{{title}}'",
  });
  await renderInApp(<RefundScreen />);
  await waitFor(() => expect(screen.getByText('refund.delete')).toBeTruthy());
  await act(async () => fireEvent.press(screen.getByText('refund.delete')));
  await waitFor(() => expect(screen.getByText("Deleted ₹50 back on 'Zepto'")).toBeTruthy());
  expect(screen.getByLabelText("Undo deleting ₹50 back on 'Zepto'")).toBeTruthy();
  expect(screen.queryByText('transaction.deleted')).toBeNull();
});

// I-451 (R6): picking another "Back to" account rewrote the expense card at the top ("Shirt … Cash") though the
// expense was paid from Bank A. The card always says the account the expense was paid from.
it('keeps the expense card on the account the expense was paid from, whatever the money goes back to', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  mockRefundId = await createRefund(mockExpenseId, {amount: 50, date: '2026-11-13', note: '', accountId: seed.bank});
  await renderInApp(<RefundScreen />);
  // The refund goes back to the bank: its row says so.
  await waitFor(() => expect(screen.getByText('refund.backTo')).toBeTruthy());
  await waitFor(() => expect(screen.getByLabelText(/^Zepto, Snacks, .+, Amex, ₹223$/)).toBeTruthy());
});
