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
import * as refundService from '../../../../../src/data/services/refundService';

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

/**
 * Audit 2026-12-24 B105: a failed read of the refunds set the list to empty, so an edit opened
 * as a new refund (prefilled, "Save" on) and saving wrote a second one. A refund that cannot be
 * read is said, with the way back; nothing can be saved over it.
 */
describe('the refunds cannot be read (B105)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('an edit does not open as a new refund', async () => {
    mockRefundId = await createRefund(mockExpenseId, {amount: 50, date: '2026-11-13', note: ''});
    jest.spyOn(refundService, 'getRefundsByExpense').mockRejectedValue(new Error('disk'));
    await renderInApp(<RefundScreen />);
    await waitFor(() => expect(screen.getByText('common.recordLoadFailed')).toBeTruthy());
    expect(screen.queryByText('refund.save')).toBeNull();
    expect(screen.queryByText('refund.addTitle')).toBeNull();
  });

  it('a refund deleted elsewhere does not open as a new one either', async () => {
    mockRefundId = 'gone';
    await renderInApp(<RefundScreen />);
    await waitFor(() => expect(screen.getByText('common.recordMissing')).toBeTruthy());
    expect(screen.queryByText('refund.save')).toBeNull();
  });
});

/**
 * Audit 2026-12-24 B145 (REF-113), B146 (REF-114): an old refund's note field went away with its
 * last letter, and a note over 50 letters was shown as wrong and saved all the same.
 */
describe('an old refund’s note', () => {
  beforeEach(async () => {
    mockRefundId = await createRefund(mockExpenseId, {amount: 50, date: '2026-11-13', note: 'Wrong size'});
  });

  it('the field stays when the note is cleared, so a new one can be typed (B145)', async () => {
    await renderInApp(<RefundScreen />);
    const note = await screen.findByDisplayValue('Wrong size');
    await fireEvent.changeText(note, '');
    expect(screen.getByPlaceholderText('refund.notePlaceholder')).toBeTruthy();
    await fireEvent.changeText(screen.getByPlaceholderText('refund.notePlaceholder'), 'Late');
    expect(screen.getByDisplayValue('Late')).toBeTruthy();
  });

  it('a note over 50 letters turns "Update" off (B146)', async () => {
    await renderInApp(<RefundScreen />);
    const note = await screen.findByDisplayValue('Wrong size');
    expect(screen.getByRole('button', {name: 'common.update'})).toBeEnabled();
    await fireEvent.changeText(note, 'n'.repeat(51));
    expect(screen.getByRole('button', {name: 'common.update'})).toBeDisabled();
    await fireEvent.changeText(screen.getByDisplayValue('n'.repeat(51)), 'n'.repeat(50));
    expect(screen.getByRole('button', {name: 'common.update'})).toBeEnabled();
  });
});

/**
 * Audit 2026-12-24 B148 (REF-106): money back dated in another year read "Snacks in December
 * falls by …", which is this year's December to any reader. Another year is named.
 */
describe('the after-line names the year of a month that is not in this one (B148)', () => {
  const thisYear = new Date().getFullYear();

  it('another year: the month with its year; this year: the month alone', async () => {
    // An expense two years back, and money back on it the same day.
    mockExpenseId = await services.createExpense(
      seed.userId,
      'Boots',
      900,
      '',
      seed.snacks,
      `${thisYear - 2}-12-28T10:00:00`,
    );
    mockRefundId = await createRefund(mockExpenseId, {amount: 100, date: `${thisYear - 2}-12-28T10:00:00`, note: ''});
    await renderInApp(<RefundScreen />);
    await waitFor(() =>
      expect(screen.getByText(new RegExp(`^Snacks in December ${thisYear - 2} falls by ₹100\\.`))).toBeTruthy(),
    );
  });

  it('this year: the month alone, as before', async () => {
    mockExpenseId = await services.createExpense(
      seed.userId,
      'Boots',
      900,
      '',
      seed.snacks,
      `${thisYear}-01-01T00:00:00`,
    );
    mockRefundId = await createRefund(mockExpenseId, {amount: 100, date: `${thisYear}-01-01T00:00:00`, note: ''});
    await renderInApp(<RefundScreen />);
    await waitFor(() => expect(screen.getByText(/^Snacks in January falls by ₹100\./)).toBeTruthy());
  });
});
