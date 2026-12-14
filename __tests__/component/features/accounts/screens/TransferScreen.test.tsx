/**
 * Move money (boards a-move, a-paybill, a-lend; the lead's decision
 * 2026-11-22): From and To list every open account on Money and Debts and
 * every person. Account to account is a transfer (and may repeat); account
 * to person a lend through the account; person to account a borrow through
 * it; person to person is refused. "After this:" shows both new balances
 * with their words. An edit sends only what changed and can delete. Real
 * LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import en from '../../../../../src/i18n/locales/en.json';
import {database} from '../../../../../src/data/database/database';
import {TransferScreen} from '../../../../../src/features/accounts/screens/TransferScreen';
import {createTransfer, getTransferById} from '../../../../../src/data/services/transferService';
import {getRules} from '../../../../../src/data/services/recurringService';
import {createAccount} from '../../../../../src/data/services/accountService';
import * as debtService from '../../../../../src/data/services/debtService';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {undoOnNavigation} from '../../../../../src/ui/context/UndoContext';
import {formatDate} from '../../../../../src/domain/dates';
import {nextRepeatOf} from '../../../../../src/features/accounts/hooks/useTransferForm';
import type {IsoDay} from '../../../../../src/domain/types';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {StorageService} from '../../../../../src/platform/storage';

type Params = {
  transferId?: string;
  debtId?: string;
  fromAccountId?: string;
  toAccountId?: string;
  fromDebtorId?: string;
  toDebtorId?: string;
  amount?: number;
};
let mockParams: Params | undefined;
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: mockParams}),
}));

const ACCOUNTS_ENGLISH = Object.fromEntries(
  Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text]),
);

let seed: AccountsSeed;
let yuva = '';
const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD
beforeEach(async () => {
  seed = await seedAccounts(); // Cash 0 (default), HDFC 5,000, Amex owing 1,500, Index fund 9,000
  yuva = await services.createDebtor('Yuva', seed.userId, null, 'Friends', null);
  resetDialogs();
  jest.mocked(goBack).mockClear();
  setEntitlement({state: 'subscribed'});
  setMockTranslations({...ACCOUNTS_ENGLISH, 'money.move': 'Move'});
  // The box lines teach for three views (HintDisclosure): each test starts on a first view.
  for (const id of ['accounts.moveFootCard', 'accounts.moveLineLoan', 'accounts.moveLinePerson']) {
    StorageService.setNumber(`hint_seen_${id}`, 0);
  }
});
afterEach(() => {
  jest.restoreAllMocks();
  setEntitlement();
  setMockTranslations({});
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async (params?: Params) => {
  mockParams = params;
  await renderInApp(<TransferScreen />);
  await settle();
  await settle();
};
const typeAmount = async (amount: string) => {
  await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), amount);
  await settle();
};
const move = async () => {
  await fireEvent.press(screen.getByRole('button', {name: 'Move'}));
  await settle();
};
const rows = async (table: string) =>
  (await database.get(table).query().unsafeFetchRaw()) as Array<Record<string, unknown>>;

it('moves money between two accounts and says both balances after it', async () => {
  await show({fromAccountId: seed.bank, toAccountId: seed.fund});
  expect(screen.getByLabelText('From, HDFC · ₹5,000')).toBeTruthy();
  expect(screen.getByLabelText('To, Index fund · ₹9,000')).toBeTruthy();
  await typeAmount('2000');
  // P5-T6, P5-F4: the after line says the totals stay; "a move is…" is no longer said.
  expect(screen.getByText('After this: HDFC ₹3,000 · Index fund ₹11,000 · totals unchanged.')).toBeTruthy();
  expect(screen.queryByText(/^A move is between two of your own accounts\./)).toBeNull();
  // F26: between two own accounts the after line already says the totals stay; no second line.
  expect(screen.queryByText(/^From and To list every account/)).toBeNull();
  await move();
  expect(await rows('transfers')).toEqual([
    expect.objectContaining({from_account_id: seed.bank, to_account_id: seed.fund, amount: 2000, date: today}),
  ]);
  expect(goBack).toHaveBeenCalled();
});

it('paying a card bill: To is the card with what you owe, From the default account', async () => {
  await show({toAccountId: seed.card});
  expect(screen.getByLabelText('To, Amex · you owe ₹1,500')).toBeTruthy();
  await typeAmount('500');
  expect(screen.getByText('After this: Cash −\u2060₹500 · Amex you owe ₹1,000 · totals unchanged.')).toBeTruthy();
  expect(screen.getByText('Interest or a late fee is separate: add it as Spent on the card.')).toBeTruthy();
  await move();
  expect(await rows('transfers')).toEqual([
    expect.objectContaining({from_account_id: seed.cash, to_account_id: seed.card, amount: 500}),
  ]);
});

it('lending to a person is a lend through the account, and does not repeat', async () => {
  await show({fromAccountId: seed.bank, toDebtorId: yuva});
  expect(screen.getByLabelText('To, Yuva · ₹0')).toBeTruthy();
  expect(screen.queryByLabelText(/^Repeat, /)).toBeNull();
  await typeAmount('2000');
  expect(screen.getByText('After this: HDFC ₹3,000 · Yuva owes you ₹2,000 · totals unchanged.')).toBeTruthy();
  expect(screen.getByText(en.accounts.moveLinePerson)).toBeTruthy();
  await move();
  expect(await rows('debts')).toEqual([
    expect.objectContaining({debtor_id: yuva, account_id: seed.bank, amount: 2000, type: 'Lend'}),
  ]);
  expect(await rows('transfers')).toEqual([]);
});

it('a person in From is a borrow through the account; two people are refused', async () => {
  await show({fromDebtorId: yuva, toAccountId: seed.bank});
  await typeAmount('300');
  await move();
  expect(await rows('debts')).toEqual([
    expect.objectContaining({debtor_id: yuva, account_id: seed.bank, amount: 300, type: 'Borrow'}),
  ]);
  const baba = await services.createDebtor('Baba', seed.userId, null, 'Family', null);
  await show({fromDebtorId: yuva, toDebtorId: baba});
  await typeAmount('10');
  expect(screen.getByText(en.accounts.twoPeople)).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Move'})).toBeDisabled();
});

// F156 (I-088): a move that cannot be made says only why, with no After line that contradicts itself.
it('shows no After line when both ends are the same person, or two people', async () => {
  await show({fromDebtorId: yuva, toDebtorId: yuva});
  await typeAmount('3000');
  expect(screen.queryByText(/^After this/)).toBeNull();
  const baba = await services.createDebtor('Baba', seed.userId, null, 'Family', null);
  await show({fromDebtorId: yuva, toDebtorId: baba});
  await typeAmount('10');
  expect(screen.getByText(en.accounts.twoPeople)).toBeTruthy();
  expect(screen.queryByText(/^After this/)).toBeNull();
});

it('the picker lists accounts and people; the same end on both sides is refused', async () => {
  let listed: string[] = [];
  let groups: Array<{label: string; ids: readonly string[]}> = [];
  let balances: ReadonlyMap<string, number> | undefined;
  jest.spyOn(SheetManager, 'show').mockImplementation(async (_id, options) => {
    const payload = (
      options as {
        payload: {
          accounts: Array<{id: string}>;
          onSelect: (id: string) => void;
          groups: Array<{label: string; ids: readonly string[]}>;
          balances: ReadonlyMap<string, number>;
        };
      }
    ).payload; // the picker's own payload
    listed = payload.accounts.map(account => account.id);
    groups = payload.groups;
    balances = payload.balances;
    payload.onSelect(`a:${seed.bank}`);
    return undefined;
  });
  await show({fromAccountId: seed.bank});
  await fireEvent.press(screen.getByLabelText(/^To, /));
  expect(listed).toEqual(
    expect.arrayContaining([`a:${seed.cash}`, `a:${seed.bank}`, `a:${seed.card}`, `a:${seed.fund}`, `p:${yuva}`]),
  );
  expect(screen.getByText(en.accounts.sameAccount)).toBeTruthy();
  // CU3: grouped Held, Owed, then People, each end with today's balance.
  expect(groups.map(group => group.label)).toEqual([en.accounts.sideHeld, en.accounts.sideOwed, 'debts.tabPerson']);
  expect(groups[1]?.ids).toEqual([`a:${seed.card}`]);
  expect(groups[2]?.ids).toContain(`p:${yuva}`);
  expect(balances?.get(`a:${seed.bank}`)).toBe(5000);
  expect(balances?.get(`a:${seed.card}`)).toBe(-1500);
});

it('a move between two accounts can repeat: saved now as the first entry of a rule from its day', async () => {
  await show({fromAccountId: seed.bank, toAccountId: seed.fund});
  await typeAmount('1000');
  await fireEvent.press(screen.getByLabelText('Repeat, Never'));
  await fireEvent.press(screen.getByText('Month'));
  await move();
  expect(await rows('transfers')).toHaveLength(1);
  expect(await getRules(seed.userId)).toEqual([
    expect.objectContaining({
      target: 'transfer',
      title: 'Move to Index fund',
      accountId: seed.bank,
      toAccountId: seed.fund,
      amount: 1000,
      cadence: 'monthly',
      startDate: today,
      nextRun: nextRepeatOf(today, 'monthly', today),
    }),
  ]);
});

// P5-L4 (ruling D-J): a repeating move into a card or a loan is named for the bill it pays.
it('a repeating move into a card is titled "Pay <card> bill"', async () => {
  await show({fromAccountId: seed.bank, toAccountId: seed.card});
  await typeAmount('900');
  await fireEvent.press(screen.getByLabelText('Repeat, Never'));
  await fireEvent.press(screen.getByText('Month'));
  await move();
  expect(await getRules(seed.userId)).toEqual([
    expect.objectContaining({target: 'transfer', title: 'Pay Amex bill', toAccountId: seed.card, amount: 900}),
  ]);
});

it('an edit changes only what was changed, and Delete waits behind a named undo (R5, D-N)', async () => {
  const id = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.fund,
    amount: 1000,
    date: today,
    note: 'SIP',
  });
  await show({transferId: id});
  await typeAmount('1200');
  // F24: the edit's own 1,000 is taken out of today's balances first (HDFC 4,000, fund 10,000 today).
  expect(screen.getByText('After this: HDFC ₹3,800 · Index fund ₹10,200 · totals unchanged.')).toBeTruthy();
  await fireEvent.press(screen.getByText('common.update'));
  await settle();
  expect(await getTransferById(id)).toMatchObject({amount: 1200, note: 'SIP', fromAccountId: seed.bank});
  await show({transferId: id});
  await fireEvent.press(screen.getByText('common.delete'));
  await settle();
  // R5, owner ruling D-N: a single move has no confirm; the undo strip shows on the screen it returns to.
  expect(dialogsSaid()).toEqual([]);
  expect(screen.getByTestId('undo-card')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'transaction.undoDeleting'})).toBeTruthy();
  expect(await getTransferById(id)).not.toBeNull();
  await act(() => undoOnNavigation('account')); // goBack() lands
  await act(() => undoOnNavigation('home')); // the next screen writes it
  await settle();
  expect(await getTransferById(id)).toBeNull();
});

it('editing a transfer deleted elsewhere says so and cannot save it as a new one', async () => {
  await show({transferId: 'gone'});
  expect(screen.getByText('common.recordMissing')).toBeTruthy();
  await typeAmount('10');
  expect(screen.getByRole('button', {name: 'common.update'})).toBeDisabled();
  expect(await rows('transfers')).toEqual([]);
});

// F26: the box's line follows the kinds at its ends (accountCopy.moveRuleKey).
it('the footnote fits the ends: a card says "on the card", a loan or a person added with Pro does not (DEBT-5)', async () => {
  await show({fromAccountId: seed.bank, toAccountId: seed.card});
  expect(screen.getByText(en.accounts.moveFootCard)).toBeTruthy();
  const neha = await createAccount(seed.userId, {
    name: 'Neha',
    type: 'loan',
    kind: 'Friends',
    openingBalance: 300,
    openingDate: null,
    icon: '',
    color: '',
  });
  await show({fromAccountId: seed.bank, toAccountId: neha});
  expect(screen.getByText(en.accounts.moveLineLoan)).toBeTruthy();
  expect(screen.queryByText(en.accounts.moveFootCard)).toBeNull();
  await show({fromAccountId: seed.bank, toDebtorId: yuva});
  expect(screen.getByText(en.accounts.moveLinePerson)).toBeTruthy();
});

// D6 (design audit 2026-12, B3): a person's lend or borrow opened from a list edits here, on the one Move
// form, and saves with updateDebtById; UpdateDebtScreen (2.8's Borrowing/Lending form) is retired for Pro.
describe('a debt row opens here to edit (D6)', () => {
  it('a lend from HDFC to Yuva: the ends are filled, a new amount saves on the same row, type and account', async () => {
    const lend = await debtService.createDebt(seed.userId, 2000, 'Trip', yuva, `${today}T10:00:00`, 'Lend', {
      accountId: seed.bank,
    });
    const update = jest.spyOn(debtService, 'updateDebtById');
    const create = jest.spyOn(debtService, 'createDebt');
    await show({debtId: lend});
    expect(screen.getByText('Edit move')).toBeTruthy();
    expect(screen.getByLabelText(/^From, HDFC · /)).toBeTruthy();
    expect(screen.getByLabelText(/^To, Yuva · /)).toBeTruthy();
    await typeAmount('2500');
    // F24: the lend's own 2,000 is taken out first (HDFC 3,000 and Yuva 2,000 today).
    expect(screen.getByText('After this: HDFC ₹2,500 · Yuva owes you ₹2,500 · totals unchanged.')).toBeTruthy();
    await fireEvent.press(screen.getByText('common.update'));
    await settle();
    expect(update).toHaveBeenCalledWith(lend, 2500, undefined, undefined, undefined, undefined);
    expect(create).not.toHaveBeenCalled();
    expect(await rows('debts')).toEqual([
      expect.objectContaining({id: lend, debtor_id: yuva, account_id: seed.bank, amount: 2500, type: 'Lend'}),
    ]);
    expect(goBack).toHaveBeenCalled();
  });

  it('a borrow into HDFC reads From Yuva, To HDFC; delete asks first, then the row is gone', async () => {
    const borrow = await debtService.createDebt(seed.userId, 300, '', yuva, `${today}T10:00:00`, 'Borrow', {
      accountId: seed.bank,
    });
    await show({debtId: borrow});
    expect(screen.getByLabelText(/^From, Yuva · /)).toBeTruthy();
    expect(screen.getByLabelText(/^To, HDFC · /)).toBeTruthy();
    answerNextDialog(false);
    await fireEvent.press(screen.getByText('common.delete'));
    await settle();
    expect(dialogsSaid()).toEqual(['warning: debt.deleteConfirm']);
    expect(await rows('debts')).toHaveLength(1);
    await fireEvent.press(screen.getByText('common.delete'));
    await settle();
    expect(await rows('debts')).toEqual([]);
    expect(goBack).toHaveBeenCalled();
  });
});

/**
 * F5 (design audit 2026-12): with one end not chosen (one account only), Move is not a silent grey
 * button: pressed, it saves nothing and names the missing side under it, in `error` and announced.
 */
it('with no To, Move stays enabled; pressed, it names the missing side and saves nothing', async () => {
  await database.write(async () => {
    for (const id of [seed.bank, seed.card, seed.fund]) {
      await (await database.get('accounts').find(id)).destroyPermanently();
    }
  });
  setMockTranslations({...ACCOUNTS_ENGLISH, 'money.move': 'Move', 'accounts.pickTo': 'Pick where it goes'});
  await show();
  await typeAmount('500');
  expect(screen.getByRole('button', {name: 'Move'})).not.toBeDisabled();
  expect(screen.queryByText('Pick where it goes')).toBeNull();
  await move();
  expect(screen.getByText('Pick where it goes')).toHaveProp('accessibilityLiveRegion', 'polite');
  expect(await rows('transfers')).toEqual([]);
  expect(goBack).not.toHaveBeenCalled();
});
