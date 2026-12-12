/**
 * One account, or one person read as an account (boards a-account, a-card,
 * a-priced, a-person): the balance today with its word, the last count,
 * Check balance (Update value when priced; none on a person) and Move; the
 * month so far as the account of its change (thesis F7), or since the start
 * with its Opening on a priced account; then the entries by day, each opening
 * where it is edited. Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import en from '../../../../../src/i18n/locales/en.json';
import {AccountScreen} from '../../../../../src/features/accounts/screens/AccountScreen';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import {createTransfer, getTransferById} from '../../../../../src/data/services/transferService';
import {createRefund} from '../../../../../src/data/services/refundService';
import {createDebt, getAllDebtsByUserIdAndDebtorId} from '../../../../../src/data/services/debtService';
import {settlePerson} from '../../../../../src/data/services/settleService';
import {SETTLEMENT_DESCRIPTION} from '../../../../../src/i18n/displayNames';
import {createAccount} from '../../../../../src/data/services/accountService';
import * as accountService from '../../../../../src/data/services/accountService';
import {createRule, materialiseDue} from '../../../../../src/data/services/recurringService';
import {goBack, navigate} from '../../../../../src/platform/navigationUtils';
import {formatDate, shiftIsoDay} from '../../../../../src/domain/dates';
import {
  formatCalendar,
  formatDisplayDate,
  getMonthNames,
  setCalendarLabels,
} from '../../../../../src/platform/dateFormat';
import type {IsoDay} from '../../../../../src/domain/types';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp, themeColors} from '../../../../harness/render';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {seedRule} from '../../../../harness/recurringSeed';
import {database} from '../../../../../src/data/database/database';
import {store} from '../../../../../src/store/store';
import {fetchDebtors} from '../../../../../src/store/slices/debtorDataSlice';
import {resetSession} from '../../../../../src/store/rootReducer';

let mockParams: {accountId: string} | {debtorId: string} = {accountId: ''};
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: mockParams}),
}));
// The swipe itself needs the gesture runtime; its two actions are what is checked, through the row's own actions.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {createElement} = require('react');
  const {View} = require('react-native');
  return {
    SwipeableRow: (props: {
      children: unknown;
      menuTitle?: string;
      accessibilityLabel?: string;
      onPress?: () => void;
      onEdit?: () => void;
      onDelete?: () => void;
    }) =>
      createElement(
        View,
        {
          testID: `swipe-${props.menuTitle ?? ''}`,
          // As the real one: the row's one element, its label and its tap (F124 moved them here from the Row).
          accessible: true,
          accessibilityLabel: props.accessibilityLabel,
          onPress: props.onPress,
          onAccessibilityAction: (event: {nativeEvent: {actionName: string}}) =>
            event.nativeEvent.actionName === 'edit' ? props.onEdit?.() : props.onDelete?.(),
        },
        props.children,
      ),
  };
});
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

// A plural key is asked for by its base name: the mock answers with its "other" form.
const ACCOUNTS_ENGLISH = Object.fromEntries(
  Object.entries(en.accounts).map(([key, text]) => [`accounts.${key.replace(/_other$/, '')}`, text]),
);

const DEBTS_TAB_ENGLISH = Object.fromEntries(
  Object.entries(en.debtsTab).map(([key, text]) => [`debtsTab.${key}`, text]),
);

let seed: AccountsSeed;
const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0 (default), HDFC 5,000, Amex owing 1,500, Index fund 9,000
  resetDialogs();
  jest.mocked(navigate).mockClear();
  setMockTranslations({...ACCOUNTS_ENGLISH, 'money.move': 'Move'});
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async (params: typeof mockParams) => {
  mockParams = params;
  await renderInApp(<AccountScreen />);
  await settle();
  await settle();
};
const line = (label: string) => screen.getByLabelText(new RegExp(`^${label}, `));

it('shows the balance, the month as the account of its change, and every entry where it is edited', async () => {
  const shoes = await services.createExpense(seed.userId, 'Shoes', 3000, '', seed.snacks, `${today}T08:00:00`, {
    accountId: seed.bank,
  });
  await createRefund(shoes, {amount: 500, date: `${today}T09:00:00`, note: ''});
  const sip = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.fund,
    amount: 1000,
    date: today,
    note: 'SIP',
  });
  await show({accountId: seed.bank});
  const top = screen.getByTestId('account-balance');
  expect(within(top).getByText(/^Balance · today, /)).toBeTruthy();
  // 5,000 − 3,000 + 500 − 1,000
  expect(within(top).getByText('₹1,500')).toBeTruthy();
  expect(within(top).getByText('Never checked')).toBeTruthy();
  expect(line('Money in').props['accessibilityLabel']).toBe('Money in, ₹0');
  expect(line('Spent').props['accessibilityLabel']).toBe('Spent, −\u2060₹2,500');
  expect(line('Moves \\(net\\)').props['accessibilityLabel']).toBe('Moves (net), −\u2060₹1,000'); // P5-L4
  expect(line('Check gap').props['accessibilityLabel']).toBe('Check gap, ₹0'); // D-J (P5-L1)
  expect(line('Change').props['accessibilityLabel']).toBe('Change, −\u2060₹3,500');
  expect(screen.getByText('To Index fund')).toBeTruthy();
  expect(screen.getByText('Move · SIP')).toBeTruthy();
  // The refund row carries its expense's title too: money back for those shoes.
  expect(screen.getByLabelText('Shoes, Got money back · Snacks, +\u2060₹500')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Shoes, Snacks, −\u2060₹3,000'));
  expect(navigate).toHaveBeenLastCalledWith('UpdateTransactionScreen', {expenseId: shoes});
  await fireEvent.press(screen.getByText('To Index fund'));
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {transferId: sip});
  await fireEvent.press(screen.getByLabelText('Check balance'));
  expect(navigate).toHaveBeenLastCalledWith('ReconcileScreen', {accountId: seed.bank});
  await fireEvent.press(screen.getByLabelText('Move'));
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {fromAccountId: seed.bank});
});

// F136 (A-076): as on Home, an entry a rule made asks "just this one, or the recurring entry?" first.
it('asks just this one or the recurring entry when a rule-made row is opened', async () => {
  await act(async () => setEntitlement({state: 'lifetime'}));
  const rule = await seedRule(seed, {startDate: today}, today);
  await materialiseDue(seed.userId, today);
  const [made] = (await database.get('expenses').query().unsafeFetchRaw()) as Array<{
    id: string;
    recurring_id: string | null;
  }>; // the expenses table's own columns
  expect(made?.recurring_id).toBe(rule);
  await show({accountId: seed.bank});
  answerNextDialog('rule');
  await fireEvent.press(screen.getByLabelText(/^Rent, /));
  await settle();
  expect(dialogsSaid()).toEqual(['info: recurring.editWhich']);
  expect(navigate).toHaveBeenLastCalledWith('RuleFormScreen', {ruleId: rule, fromEntryId: made?.id});
  await act(async () => resetEntitlement());
});

// A1 (ruling D-J): a tap on a check opens it on Check balance to edit, never a delete question; its
// line says "Matched" at a zero gap, else "Check gap" or "Value change" with the gap.
it('a count that matched says "Matched", and a tap opens it to edit with no question', async () => {
  const {id} = await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: today, note: ''});
  await show({accountId: seed.bank});
  // A2: the count line says it is the last check, so it is not read as today's figure.
  expect(screen.getByText(/^Last checked .*: it matched$/)).toBeTruthy();
  expect(screen.getByText('Matched')).toBeTruthy();
  await fireEvent.press(screen.getByText('Checked: ₹5,000'));
  await settle();
  expect(navigate).toHaveBeenLastCalledWith('ReconcileScreen', {accountId: seed.bank, checkpointId: id});
  expect(dialogsSaid()).toEqual([]);
});

it('a count with a gap names it a check gap, signed', async () => {
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5100, date: today, note: ''});
  await show({accountId: seed.bank});
  expect(screen.getByText('Check gap +\u2060₹100')).toBeTruthy();
  // A2 with ruling D-J: the line under the figure names the gap the same way.
  expect(screen.getByText(/^Last checked .*: Check gap \+\u2060₹100$/)).toBeTruthy();
});

it('entry rows swipe: edit opens the entry; a check asks first, a move or a spent goes with Undo (A1, D-N)', async () => {
  setMockTranslations({
    ...ACCOUNTS_ENGLISH,
    'money.move': 'Move',
    'transaction.deleted': "Deleted '{{title}}' {{amount}}",
    'transaction.undoDeleting': "Undo deleting '{{title}}' {{amount}}",
  });
  const {id} = await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5100, date: today, note: ''});
  const move = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.cash,
    amount: 300,
    date: today,
    note: '',
  });
  await services.createExpense(seed.userId, 'Shoes', 250, '', seed.snacks, `${today}T08:00:00`, {
    accountId: seed.bank,
  });
  await show({accountId: seed.bank});
  const act$ = (title: string, actionName: 'edit' | 'delete') =>
    fireEvent(screen.getByTestId(`swipe-${title}`), 'accessibilityAction', {nativeEvent: {actionName}});
  await act$('Checked: ₹5,100', 'edit');
  expect(navigate).toHaveBeenLastCalledWith('ReconcileScreen', {accountId: seed.bank, checkpointId: id});
  await act$('To Cash', 'edit');
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {transferId: move});
  // A check keeps its danger confirm.
  answerNextDialog(false);
  await act$('Checked: ₹5,100', 'delete');
  await settle();
  expect(dialogsSaid()).toEqual([`warning: ${en.accounts.removeCheckpointConfirm}`]);
  // A spent: no confirm, the strip names it and the row hides; Undo brings it back.
  await act$('Shoes', 'delete');
  await settle();
  expect(dialogsSaid()).toHaveLength(1);
  expect(screen.getByText("Deleted 'Shoes' ₹250")).toBeTruthy();
  expect(screen.queryByTestId('swipe-Shoes')).toBeNull();
  await fireEvent.press(screen.getByLabelText("Undo deleting 'Shoes' ₹250"));
  await settle();
  expect(screen.getByTestId('swipe-Shoes')).toBeTruthy();
  // A move: hidden at once; the next delete writes it.
  await act$('To Cash', 'delete');
  await settle();
  expect(screen.queryByTestId('swipe-To Cash')).toBeNull();
  expect(await getTransferById(move)).not.toBeNull();
  await act$('Shoes', 'delete');
  await settle();
  await settle();
  expect(await getTransferById(move)).toBeNull();
  expect(screen.queryByTestId('swipe-To Cash')).toBeNull();
  expect(dialogsSaid()).toHaveLength(1);
});

// A6 (fix run F1; F80): while a delete waits on the undo strip the head drops at once with the row,
// as it reads once the delete is written. Under A1 a row a later check holds leaves the balance alone.
describe('a delete waiting on the undo strip', () => {
  const deleteShoes = async () => {
    await fireEvent(screen.getByTestId('swipe-Shoes'), 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
    await settle();
    await settle();
  };
  const balanceShown = (figure: string) => within(screen.getByTestId('account-balance')).getByText(figure);
  // Undo before the test ends: an unmounted host writes what is pending, which would land in the next test.
  const undoIt = async () => {
    await fireEvent.press(screen.getByLabelText('transaction.undoDeleting'));
    await settle();
  };

  it('takes the row off the balance at once when no check holds it', async () => {
    await services.createExpense(seed.userId, 'Shoes', 250, '', seed.snacks, `${today}T08:00:00`, {
      accountId: seed.bank,
    });
    await show({accountId: seed.bank});
    expect(balanceShown('₹4,750')).toBeTruthy();
    await deleteShoes();
    expect(screen.queryByTestId('swipe-Shoes')).toBeNull();
    expect(balanceShown('₹5,000')).toBeTruthy();
    await undoIt();
    expect(balanceShown('₹4,750')).toBeTruthy();
  });

  it('keeps the balance a later check set, as the written delete will (A1)', async () => {
    await services.createExpense(seed.userId, 'Shoes', 250, '', seed.snacks, `${today}T08:00:00`, {
      accountId: seed.bank,
    });
    await new Promise<void>(resolve => setTimeout(resolve, 5)); // the check is made after the row
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4750, date: today, note: ''});
    await show({accountId: seed.bank});
    expect(balanceShown('₹4,750')).toBeTruthy();
    await deleteShoes();
    expect(screen.queryByTestId('swipe-Shoes')).toBeNull();
    expect(balanceShown('₹4,750')).toBeTruthy();
    await undoIt();
    expect(screen.getByTestId('swipe-Shoes')).toBeTruthy();
  });
});

// D1 (rulings D-B, D-O): a card reads in what-you-owe terms, positive with words, so there is no
// "below zero = you owe" legend; its table starts at what you owed and ends at what you owe now.
it('a card says what you owe in owed terms, with no legend, and Move pays into it', async () => {
  await services.createExpense(seed.userId, 'Shoes', 400, '', seed.snacks, `${today}T08:00:00`, {
    accountId: seed.card,
  });
  await show({accountId: seed.card});
  const top = screen.getByTestId('account-balance');
  expect(within(top).getByText(/^You owe · today, /)).toBeTruthy();
  expect(within(top).getByText('₹1,900')).toBeTruthy();
  expect(screen.queryByText('below zero = you owe')).toBeNull();
  expect(screen.getByLabelText(/^You owed on .*, ₹1,500$/)).toBeTruthy();
  expect(line('Spent').props['accessibilityLabel']).toBe('Spent, +\u2060₹400');
  expect(line('Change').props['accessibilityLabel']).toBe('Change, +\u2060₹400');
  expect(line('You owe now').props['accessibilityLabel']).toBe('You owe now, ₹1,900');
  // A charge reads + on the card's own list too.
  expect(screen.getByLabelText('Shoes, Snacks, +\u2060₹400')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Check what you owe'));
  expect(navigate).toHaveBeenLastCalledWith('ReconcileScreen', {accountId: seed.card});
  await fireEvent.press(screen.getByLabelText('Move'));
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {toAccountId: seed.card});
});

// ACC-007 (manual-2026-12): a card paid past zero read "Owes you · today" at the head and "You owe now
// −₹2,000" at the table's foot. The foot follows the head (D-B): the word says the direction, the figure
// reads positive.
it('a card in credit ends its table in the head’s words: "Owes you now", positive', async () => {
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.card,
    amount: 3500,
    date: today,
    note: '',
  });
  await show({accountId: seed.card});
  const top = screen.getByTestId('account-balance');
  expect(within(top).getByText(/^Owes you · today, /)).toBeTruthy();
  expect(within(top).getByText('₹2,000')).toBeTruthy();
  expect(screen.queryByLabelText(/^You owe now, /)).toBeNull();
  expect(line('Owes you now').props['accessibilityLabel']).toBe('Owes you now, ₹2,000');
});

it('a priced account reads since the start: Opening, moves, value change, and its Opening at the start', async () => {
  await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9200, date: today, note: ''});
  await show({accountId: seed.fund});
  expect(screen.getByText(/^Value as checked .* · no entries since$/)).toBeTruthy();
  expect(screen.getByText('Since the start')).toBeTruthy();
  expect(screen.getByLabelText('Opening, ₹9,000')).toBeTruthy();
  expect(line('Value change').props['accessibilityLabel']).toBe('Value change, +\u2060₹200');
  expect(line('Balance').props['accessibilityLabel']).toBe('Balance, ₹9,200');
  expect(screen.getByText('Checked: ₹9,200')).toBeTruthy();
  expect(screen.getByText('Value change +\u2060₹200')).toBeTruthy();
  expect(screen.getByText('At the start')).toBeTruthy();
  expect(screen.getByText('What it already held. In no period.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Update value'));
  expect(navigate).toHaveBeenLastCalledWith('ReconcileScreen', {accountId: seed.fund});
});

it('a person is the same screen: their balance from the debt rows, every row a move, no count', async () => {
  const anindita = await services.createDebtor('Anindita', seed.userId, null, 'Friends', null);
  const lend = await createDebt(seed.userId, 2000, '', anindita, `${today}T10:00:00`, 'Lend', {
    accountId: seed.bank,
  });
  // A row with no account went through the default account (§19 G2 reading (a)).
  await createDebt(seed.userId, 500, 'Paid back', anindita, `${today}T11:00:00`, 'Borrow');
  await show({debtorId: anindita});
  const top = screen.getByTestId('account-balance');
  expect(within(top).getByText(/^Owes you · today, /)).toBeTruthy();
  expect(within(top).getByText('₹1,500')).toBeTruthy();
  // A person has no counts, so no check status under the figure.
  expect(within(top).queryByText('Never checked')).toBeNull();
  expect(screen.queryByLabelText('Check balance')).toBeNull();
  expect(screen.getByText('below zero = you owe')).toBeTruthy();
  expect(line('Moves \\(net\\)').props['accessibilityLabel']).toBe('Moves (net), +\u2060₹1,500'); // P5-L4
  // A person has only moves: no Money in, Spent or Unexplained row, always ₹0 (P5-A1).
  expect(screen.queryByLabelText(/^(Money in|Spent|Check gap), /)).toBeNull();
  // D6: each row says what happened, through which account; a typed note sits under it.
  expect(screen.getByText('You lent ₹2,000 · from HDFC')).toBeTruthy();
  expect(screen.getByText('You borrowed ₹500 · to Cash')).toBeTruthy();
  expect(screen.getByText('Paid back')).toBeTruthy();
  // D6: a lend opens on the Move form to edit (UpdateDebtScreen is retired for Pro).
  await fireEvent.press(screen.getByText('You lent ₹2,000 · from HDFC'));
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {debtId: lend});
  await fireEvent.press(screen.getByLabelText('Move'));
  expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {toDebtorId: anindita});
  // Settle up (board a-settle) is the person's third button.
  await fireEvent.press(screen.getByLabelText('debtsTab.settleUp'));
  expect(navigate).toHaveBeenLastCalledWith('SettleScreen', {debtorId: anindita});
});

// D6, D-M: a settlement is not edited (a let-go one's expense or money in would not follow). A tap
// offers only its delete, with a confirm; a let-go one's confirm names the row that goes with it.
it('a settlement row opens no form: a tap asks to delete it, and a let-go one names its pair', async () => {
  const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
  await createDebt(seed.userId, 900, 'Dinner', asha, `${today}T09:00:00`, 'Lend', {accountId: seed.bank});
  await settlePerson(seed.userId, {
    debtorId: asha,
    amount: 400,
    date: `${today}T10:00:00`,
    way: 'paidBack',
    accountId: seed.bank,
    description: SETTLEMENT_DESCRIPTION,
    title: 'Asha',
  });
  await settlePerson(seed.userId, {
    debtorId: asha,
    amount: 500,
    date: `${today}T11:00:00`,
    way: 'letGo',
    categoryId: seed.snacks,
    accountId: null,
    description: SETTLEMENT_DESCRIPTION,
    title: 'Asha',
  });
  await show({debtorId: asha});
  answerNextDialog(false);
  await fireEvent.press(screen.getByText('Settled up ₹400'));
  await settle();
  expect(navigate).not.toHaveBeenCalledWith('TransferScreen', expect.anything());
  expect(dialogsSaid()).toEqual(['warning: debts.settlementDeleteConfirm']);
  resetDialogs();
  answerNextDialog(true);
  await fireEvent.press(screen.getByText('Settled up ₹500'));
  await settle();
  await settle();
  expect(dialogsSaid()).toEqual(['warning: debts.linkedDeleteConfirm']);
  const left = await getAllDebtsByUserIdAndDebtorId(seed.userId, asha);
  expect(left.map(d => d.amount).sort()).toEqual([400, 900]);
});

it('a loan or a card has no Settle up (canvas a-card draws none; a person is a debtor now, owner decision 1)', async () => {
  const carLoan = await createAccount(seed.userId, {
    name: 'Car loan',
    type: 'loan',
    kind: '',
    openingBalance: -300,
    openingDate: null,
    icon: '',
    color: '',
  });
  await show({accountId: carLoan});
  expect(screen.queryByLabelText('debtsTab.settleUp')).toBeNull();
  await show({accountId: seed.card});
  expect(screen.queryByLabelText('debtsTab.settleUp')).toBeNull();
});

it('with Pro, a 2.8 card tally opens with the move to a real account (A2); a person under Friends does not', async () => {
  await act(async () => setEntitlement({state: 'lifetime'}));
  const tally = await services.createDebtor('HDFC card', seed.userId, null, 'Credit Card', null);
  const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
  // Debts, the only way in, has read the people into the store.
  await act(async () => {
    await store.dispatch(fetchDebtors());
  });
  await show({debtorId: tally});
  expect(screen.getByText('debts.moveToCard')).toBeTruthy();
  await show({debtorId: asha});
  expect(screen.queryByText('debts.moveToCard')).toBeNull();
  await act(async () => resetEntitlement());
});

it('P5-A1: a month with nothing in it says so in one line, not six rows of ₹0', async () => {
  // Cash is 0 with no entry at all.
  await show({accountId: seed.cash});
  expect(
    within(screen.getByTestId('account-period')).getByText('No money in, spending, moves or gaps this month'),
  ).toBeTruthy();
  expect(screen.queryByLabelText(/^Moves \(net\), /)).toBeNull();
  expect(screen.queryByLabelText(/^Change, /)).toBeNull();
});

it('an account that no longer exists says so', async () => {
  await show({accountId: 'gone'});
  expect(screen.getByText('common.recordMissing')).toBeTruthy();
});

// Ruling D-J (design audit A4): the link reads "Earlier entries" and the block it opens "Earlier · N more".
describe('rows before the period (audit 2026-11-29 H4, thesis P7)', () => {
  // The month starts on the 1st by default: the period is this calendar month.
  const seam = shiftIsoDay(`${today.slice(0, 7)}-01`, -1);
  const month = getMonthNames()[Number(today.slice(5, 7)) - 1] ?? '';

  it('a person with only older rows: each one opens where it is edited', async () => {
    const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
    const old = await createDebt(seed.userId, 700, 'October lend', asha, `${seam}T23:30:00`, 'Lend', {
      accountId: seed.bank,
    });
    await show({debtorId: asha});
    expect(screen.queryByText('October lend')).toBeNull();
    await fireEvent.press(screen.getByText('Earlier entries'));
    await settle();
    await settle();
    await fireEvent.press(screen.getByText('October lend'));
    expect(navigate).toHaveBeenLastCalledWith('TransferScreen', {debtId: old});
    expect(screen.getByText('Earlier · 1 more')).toBeTruthy(); // now the title over the older rows (D-J)
  });

  // F129 (A-069, PER-012): with nothing earlier, it is said at once; no "Earlier entries" that finds none.
  it('a person with only rows this month says there is nothing before it, with no button', async () => {
    const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
    await createDebt(seed.userId, 700, 'Lunch', asha, `${today}T09:00:00`, 'Lend', {accountId: seed.bank});
    await show({debtorId: asha});
    expect(screen.getByText(`Nothing before ${month}`)).toBeTruthy();
    expect(screen.queryByText('Earlier entries')).toBeNull();
  });

  it('an account: an older count opens to edit (A1), and with nothing older offers none (F129)', async () => {
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4900, date: seam, note: ''});
    await show({accountId: seed.bank});
    await fireEvent.press(screen.getByText('Earlier entries'));
    await settle();
    await settle();
    await fireEvent.press(screen.getByText('Checked: ₹4,900'));
    await settle();
    expect(navigate).toHaveBeenLastCalledWith('ReconcileScreen', expect.objectContaining({accountId: seed.bank}));
    expect(dialogsSaid()).toEqual([]);
    // F129: Cash has nothing dated before the period, so "Earlier entries" is not offered at all.
    await show({accountId: seed.cash});
    expect(screen.queryByText('Earlier entries')).toBeNull();
  });

  it('a priced account lists since the start and offers nothing older', async () => {
    await show({accountId: seed.fund});
    expect(screen.queryByText('Earlier entries')).toBeNull();
  });
});

// X26 (design audit 2026-12): while the account is read (or with no user yet, when it never is), the
// screen is the header-only shell Net worth shows, so there is always a way back.
it('shows the header with its back control before the account is read', async () => {
  store.dispatch(resetSession()); // no user: the read never starts, so the screen stays loading
  await show({accountId: seed.bank});
  await fireEvent.press(screen.getByRole('button', {name: 'common.goBack'}));
  expect(jest.mocked(goBack)).toHaveBeenCalled();
  expect(screen.queryByTestId('account-balance')).toBeNull();
});

// Design audit 2026-12, Phase 5 slice A: NEW-4 (a failed read is not "missing"), D14 (a card or a loan at
// zero still says what you owe), A5 (one day label everywhere: Today, Yesterday, else weekday and day),
// A4 + ruling D-J (the earlier block reads "Earlier · N more" and closes on the period's opening),
// A9 (the legend is a note, not a figure), D13 (an owed account's figures are ink), D15 (the next
// repayment under the count line), D17 (a person's Settle up is the filled action, first).
describe('design audit Phase 5 (accounts)', () => {
  const seam = shiftIsoDay(`${today.slice(0, 7)}-01`, -1);
  const month = getMonthNames()[Number(today.slice(5, 7)) - 1] ?? '';

  it('a read that fails shows the data-error state, never "no longer exists"', async () => {
    const read = jest.spyOn(accountService, 'getAccountById').mockRejectedValue(new Error('disk'));
    try {
      await show({accountId: seed.bank});
      expect(screen.getByText('dataError.banner')).toBeTruthy();
      expect(screen.queryByText('common.recordMissing')).toBeNull();
    } finally {
      read.mockRestore();
    }
  });

  it('a card at zero says "You owe" with ₹0, not "Balance"', async () => {
    const card = await createAccount(seed.userId, {
      name: 'Visa',
      type: 'card',
      openingBalance: 0,
      openingDate: null,
      icon: 'credit-card',
      color: '#224466',
    });
    await show({accountId: card});
    const top = screen.getByTestId('account-balance');
    expect(within(top).getByText(/^You owe · today, /)).toBeTruthy();
    expect(within(top).getByText('₹0')).toBeTruthy();
    expect(within(top).queryByText(/^Balance · today, /)).toBeNull();
  });

  it('labels every day the same way: the older block and a priced account too', async () => {
    setCalendarLabels({today: 'Today', tomorrow: 'Tomorrow', yesterday: 'Yesterday'});
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.fund,
      amount: 100,
      date: today,
      note: '',
    });
    await services.createExpense(seed.userId, 'Tea', 50, '', seed.snacks, `${seam}T08:00:00`, {
      accountId: seed.bank,
    });
    await show({accountId: seed.fund});
    expect(screen.getByText('Today')).toBeTruthy();
    await show({accountId: seed.bank});
    await fireEvent.press(screen.getByText('Earlier entries'));
    await settle();
    await settle();
    expect(screen.getByText(formatCalendar(seam))).toBeTruthy();
    expect(screen.queryByText(formatDisplayDate(seam, 'date'))).toBeNull();
  });

  it('the earlier block is titled with its count and closes on what was there when the month began', async () => {
    await services.createExpense(seed.userId, 'Tea', 50, '', seed.snacks, `${seam}T08:00:00`, {
      accountId: seed.bank,
    });
    await services.createExpense(seed.userId, 'Bus', 20, '', seed.snacks, `${seam}T09:00:00`, {
      accountId: seed.bank,
    });
    await show({accountId: seed.bank});
    expect(screen.queryByText(`Before ${month}`)).toBeNull();
    await fireEvent.press(screen.getByText('Earlier entries'));
    await settle();
    await settle();
    expect(screen.getByText('Earlier · 2 more')).toBeTruthy();
    // 5,000 less 70: what the bank held on the day before the period (its month is empty, so the table is one line).
    expect(screen.getByLabelText(`On ${formatDisplayDate(seam, 'dayMonth')}, ₹4,930`)).toBeTruthy();
  });

  it("a person's legend is a quiet note, not a figure", async () => {
    const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
    await createDebt(seed.userId, 300, '', asha, `${today}T10:00:00`, 'Lend', {accountId: seed.bank});
    await show({debtorId: asha});
    expect(screen.getByTestId('heading-note')).toHaveTextContent('below zero = you owe');
    // D16: a person has only moves; the other totals are said once to be none.
    expect(within(screen.getByTestId('account-period')).getByText(en.accounts.personNoOtherTotals)).toBeTruthy();
  });

  it("a payment into a card is ink, not green, and a loan's next repayment shows under its figure", async () => {
    const colors = await themeColors();
    setMockTranslations({...ACCOUNTS_ENGLISH, ...DEBTS_TAB_ENGLISH, 'money.move': 'Move'});
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.card,
      amount: 300,
      date: today,
      note: '',
    });
    const loan = await createAccount(seed.userId, {
      name: 'Car loan',
      type: 'loan',
      openingBalance: -50000,
      openingDate: null,
      icon: 'car',
      color: '#224466',
    });
    const next = shiftIsoDay(today, 10);
    await createRule(
      seed.userId,
      {
        target: 'transfer',
        title: 'Car loan',
        categoryId: '',
        accountId: seed.bank,
        toAccountId: loan,
        amount: 12832,
        cadence: 'monthly',
        interval: 1,
        startDate: next,
        endDate: null,
        remindDaysBefore: null,
      },
      today,
    );
    await show({accountId: seed.card});
    // The row, its day and the Moves line: a payment lowers what you owe, and none of it is green.
    for (const figure of screen.getAllByText('−\u2060₹300')) {
      expect(figure).toHaveStyle({color: colors.primaryText});
    }
    await show({accountId: loan});
    expect(
      within(screen.getByTestId('account-balance')).getByText(
        `Repayment ₹12,832 · ${formatDisplayDate(next, 'dayMonth')}`,
      ),
    ).toBeTruthy();
  });

  it("a person's Settle up is the filled action and comes before Move", async () => {
    const colors = await themeColors();
    const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
    await createDebt(seed.userId, 300, '', asha, `${today}T10:00:00`, 'Lend', {accountId: seed.bank});
    await show({debtorId: asha});
    const top = screen.getByTestId('account-balance');
    const names = within(top)
      .getAllByRole('button')
      .map(button => button.props['accessibilityLabel'] as string); // every pill carries its label
    expect(names).toEqual(['debtsTab.settleUp', 'Move']);
    expect(within(top).getByRole('button', {name: 'debtsTab.settleUp'})).toHaveStyle({
      backgroundColor: colors.primaryText,
    });
    expect(within(top).getByRole('button', {name: 'Move'})).not.toHaveStyle({backgroundColor: colors.primaryText});
  });

  it('a repayment that was due and not paid reads as Debts says it: when it was due, and Needs you', async () => {
    setMockTranslations({...ACCOUNTS_ENGLISH, ...DEBTS_TAB_ENGLISH, 'money.move': 'Move'});
    const loan = await createAccount(seed.userId, {
      name: 'Bike loan',
      type: 'loan',
      openingBalance: -20000,
      openingDate: null,
      icon: 'bike',
      color: '#224466',
    });
    const due = shiftIsoDay(today, -3);
    await createRule(
      seed.userId,
      {
        target: 'transfer',
        title: 'Bike loan',
        categoryId: '',
        accountId: seed.bank,
        toAccountId: loan,
        amount: 2000,
        cadence: 'monthly',
        interval: 1,
        startDate: due,
        endDate: null,
        remindDaysBefore: null,
      },
      due as IsoDay, // made as of that day, so its first run is still waiting
    );
    await show({accountId: loan});
    const nextLine = screen.getByTestId('account-next-move');
    expect(within(nextLine).getByText(`Repayment was due ${formatDisplayDate(due, 'dayMonth')}`)).toBeTruthy();
    expect(within(nextLine).getByText('Needs you')).toBeTruthy();
  });
});

describe('design audit Phase 7 (words, D-J)', () => {
  it('a card reads its moves in owed terms: a payment in is "Borrowed less paid back", below zero', async () => {
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.card,
      amount: 300,
      date: today,
      note: '',
    });
    await show({accountId: seed.card});
    // The card owed 1,500; a 300 payment from the bank brings it to 1,200. The figure keeps D1's turned sign.
    expect(line('Borrowed less paid back').props['accessibilityLabel']).toBe('Borrowed less paid back, −\u2060₹300');
    expect(screen.queryByLabelText(/^Moves \(net\), /)).toBeNull();
    expect(line('You owe now').props['accessibilityLabel']).toBe('You owe now, ₹1,200');
  });
});
