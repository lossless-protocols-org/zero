/**
 * The Debts tab (boards a-debts, a-free-debts; design audit 2026-12 P4-H17,
 * P5-D1, P5-D2, P5-L2, D-B). Free: "You owe" and "Owed to you" as a split
 * with no net figure, people under their headings with subtotals, Edit headings, the
 * sentence on why there is no net worth, and nothing of Pro's. Pro: Owed
 * today with its two parts (thesis S5), owed accounts and people together
 * under the owner's headings, a card's bill from the next repeating move into
 * it, and one plus that opens the add form on Owed. Real LokiJS database.
 */
import React from 'react';
import {StyleSheet, type ViewStyle} from 'react-native';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import {DebtsScreen} from '../../../../../src/features/money/screens/DebtsScreen';
import {createAccount} from '../../../../../src/data/services/accountService';
import {createDebt} from '../../../../../src/data/services/debtService';
import {database} from '../../../../../src/data/database/database';
import type {Debt} from '../../../../../src/data/database/models/Debt';
import {createRule} from '../../../../../src/data/services/recurringService';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import {SheetManager} from 'react-native-actions-sheet';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp, themeColors} from '../../../../harness/render';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
let mockLargeText = false;
jest.mock('../../../../../src/ui/hooks/useLargeText', () => ({useLargeText: () => mockLargeText}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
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
      extraActions?: readonly {name: string; label: string; onPress: () => void}[];
    }) =>
      createElement(
        View,
        {
          testID: `swipe-${props.menuTitle ?? ''}`,
          // As the real one: the row's one element, its label and its tap (F124 moved them here from the Row).
          accessible: true,
          accessibilityLabel: props.accessibilityLabel,
          onPress: props.onPress,
          // The row's menu: edit, delete and any extra action (P5-J3: Settle up), by name.
          accessibilityActions: (props.extraActions ?? []).map(({name, label}) => ({name, label})),
          onAccessibilityAction: (event: {nativeEvent: {actionName: string}}) => {
            const extra = props.extraActions?.find(action => action.name === event.nativeEvent.actionName);
            if (extra) {
              extra.onPress();
            } else if (event.nativeEvent.actionName === 'edit') {
              props.onEdit?.();
            } else {
              props.onDelete?.();
            }
          },
        },
        props.children,
      ),
  };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const showSheet = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);

let seed: AccountsSeed;
let riya = '';
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0, bank 5,000, card owing 1,500, fund 9,000
  riya = await services.createDebtor('Riya', seed.userId, 'user', 'Friends', '#222222');
  await createDebt(seed.userId, 700, 'lent', riya, '2026-11-08T10:00:00', 'Lend');
  setMockTranslations({
    'accounts.youOweLower': 'you owe {{amount}}',
    'debtsTab.owedToYouLower': 'owed to you {{amount}}',
    'debtsTab.youOwePart': 'You owe {{amount}}',
    'debtsTab.owedToYouPart': 'Owed to you {{amount}}',
    'debtsTab.bill': 'Bill {{amount}} · {{date}}',
    'debtsTab.billWasDue': 'Bill was due {{date}}',
    'debtsTab.needsYouTag': 'Needs you',
    'debtsTab.lastEntry': 'Last entry',
    'debtsTab.noteOwesYou': 'owes you',
    'debtsTab.noteYouOwe': 'you owe',
    'accounts.lineYouOwe': 'You owe',
    'accounts.lineOwedToYou': 'Owed to you',
    'debtsTab.youOweNetToday': 'You owe, net · today, {{date}}',
    'debtsTab.owedToYouNetToday': 'Owed to you, net · today, {{date}}',
    'debtsTab.nothingOwedNetToday': 'Nothing owed, net · today, {{date}}',
    'debtsTab.withPeopleToday': 'With people · today, {{date}}',
  });
  jest.mocked(navigate).mockClear();
  showSheet.mockClear();
  resetDialogs();
});
afterEach(() => {
  mockLargeText = false;
  setMockTranslations({});
  setEntitlement();
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
/** A book with no person and no owed account: only the default Cash. */
const emptyBook = async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  const userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await store.dispatch(fetchUserData());
};
const show = async () => {
  await renderInApp(<DebtsScreen />);
  await settle();
  await settle();
};

it('free: the split with no net figure, people under their heading with its subtotal, the note, and nothing of Pro’s', async () => {
  await services.createDebtor('Baba', seed.userId, 'user', 'Family', '#222222');
  await show();
  // P4-H17: Free's SummaryFigure is the split only; no net figure (the honesty rule).
  const people = screen.getByTestId('debts-people');
  expect(within(people).getByText(/^With people · today, /)).toBeTruthy();
  expect(within(people).getByText('You owe')).toBeTruthy();
  expect(within(people).getByText('₹0')).toBeTruthy();
  expect(within(people).getByText('Owed to you')).toBeTruthy();
  expect(within(people).getByText('₹700')).toBeTruthy();
  expect(screen.getByText('Friends')).toBeTruthy();
  expect(screen.getByText('owed to you ₹700')).toBeTruthy();
  expect(screen.getByText('Riya')).toBeTruthy();
  // P5-D1: the heading already says which way, so its rows drop "Owes you ·".
  expect(screen.getByText('Last entry')).toBeTruthy();
  expect(screen.getByText('Family')).toBeTruthy();
  expect(screen.getByText('debtsTab.nothingBetween')).toBeTruthy();
  // P5-D2, ruling D-I: the honesty note is a required HintDisclosure, in full on the first views.
  expect(screen.getByText('debtsTab.noNetWorth')).toBeTruthy();
  // The accounts exist in the database (a lapsed Pro user's), and none of them shows.
  expect(screen.queryByText('Amex')).toBeNull();
  expect(screen.queryByTestId('debts-owed')).toBeNull();
  await fireEvent.press(screen.getByLabelText('debts.addToDebts'));
  expect(navigate).toHaveBeenLastCalledWith('AddDebtorScreen');
  await fireEvent.press(screen.getByText('Riya'));
  expect(navigate).toHaveBeenLastCalledWith('IndividualDebtsScreen', {debtorId: riya});
});

// Owner walk 2026-12-12: "You owe · Bill ₹11,718 on 12 Jan" wrapped, so those cards were taller. The
// direction words move from the line's start to a small note under the amount (a cue beyond colour,
// as P5-D1 asks), so the line stays one line and every card is the same height.
it('P5-D1: a row keeps its direction words when its heading holds both ways, under its amount', async () => {
  const mona = await services.createDebtor('Mona', seed.userId, 'user', 'Friends', '#222222');
  await createDebt(seed.userId, 300, 'tea', mona, '2026-11-09T10:00:00', 'Borrow');
  await show();
  expect(screen.getAllByText('Last entry')).toHaveLength(2);
  expect(screen.queryByText(/^(Owes you|You owe) · /)).toBeNull();
  expect(screen.getByText('owes you')).toBeTruthy();
  expect(screen.getByText('you owe')).toBeTruthy();
});

it('Edit headings opens the sheet with every heading and its rows (the sheet counts them by kind, D8)', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText('debtsTab.editHeadings'));
  expect(showSheet).toHaveBeenCalledWith(
    'edit-headings-sheet',
    expect.objectContaining({
      payload: expect.objectContaining({
        headings: [expect.objectContaining({label: 'Friends', rows: {accountIds: [], debtorIds: [riya]}})],
      }),
    }),
  );
});

it('swipe right edits a person; left asks, then deletes a person with no entries', async () => {
  const mona = await services.createDebtor('Mona', seed.userId, 'user', 'Friends', '#222222');
  await show();
  await fireEvent(screen.getByTestId('swipe-Riya'), 'accessibilityAction', {nativeEvent: {actionName: 'edit'}});
  expect(navigate).toHaveBeenLastCalledWith('UpdateDebtorScreen', {debtorId: riya});
  await fireEvent(screen.getByTestId('swipe-Mona'), 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
  await settle();
  expect(dialogsSaid()).toEqual(['warning: debtor.deleteConfirm']);
  expect(await services.getDebtorByDebtorId(mona)).toBeNull();
});

// P5-J3 (design audit 2026-12): Settle up from the Debts row's menu, 3 taps to settle; a card or a loan has none.
it('P5-J3 a person who owes or is owed has Settle up in the row menu; it opens the settle form', async () => {
  await show();
  const riyaRow = screen.getByTestId('swipe-Riya');
  expect(riyaRow.props['accessibilityActions']).toEqual([{name: 'settle', label: 'debtsTab.settleUp'}]);
  await fireEvent(riyaRow, 'accessibilityAction', {nativeEvent: {actionName: 'settle'}});
  expect(navigate).toHaveBeenLastCalledWith('SettleScreen', {debtorId: riya});
});

it('P5-J3 a person at zero has no Settle up', async () => {
  await services.createDebtor('Mona', seed.userId, 'user', 'Friends', '#222222');
  await show();
  expect(screen.getByTestId('swipe-Mona').props['accessibilityActions']).toEqual([]);
});

it('a person with entries is refused at once, with the reason and no question first (DEBT-1, DEBT-4, §19 G15)', async () => {
  // Riya's only row names no account: under G2 it went through the default account.
  await show();
  await fireEvent(screen.getByTestId('swipe-Riya'), 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
  await settle();
  expect(dialogsSaid()).toEqual(['info: debtsTab.personInUse']);
  expect(await services.getDebtorByDebtorId(riya)).not.toBeNull();
});

it('a person with an entry through an account is refused at once too', async () => {
  await createDebt(seed.userId, 100, 'rent', riya, '2026-11-09T10:00:00', 'Lend', {accountId: seed.bank});
  await show();
  await fireEvent(screen.getByTestId('swipe-Riya'), 'accessibilityAction', {nativeEvent: {actionName: 'delete'}});
  await settle();
  expect(dialogsSaid()).toEqual(['info: debtsTab.personInUse']);
  expect(await services.getDebtorByDebtorId(riya)).not.toBeNull();
});

// F133 (A-073): Debts hands its scroll to the add button, which steps aside while the list moves down.
it('fades the add button while the list scrolls down', async () => {
  await show();
  expect(screen.getByTestId('fab-corner').props['pointerEvents']).toBe('auto');
  await fireEvent.scroll(screen.getByTestId('debts-scroll'), {nativeEvent: {contentOffset: {x: 0, y: 200}}});
  expect(screen.getByTestId('fab-corner').props['pointerEvents']).toBe('none');
});

it('D18 free: nothing yet says who goes here and offers to add a person', async () => {
  await emptyBook();
  await show();
  const empty = screen.getByTestId('empty-state');
  expect(within(empty).getByText('debtsTab.emptyFree')).toBeTruthy();
  await fireEvent.press(within(empty).getByRole('button', {name: 'debtor.addTitle'}));
  expect(navigate).toHaveBeenLastCalledWith('AddDebtorScreen');
});

describe('with Pro', () => {
  beforeEach(() => setEntitlement({state: 'subscribed'}));

  it('at a large text size You owe and Owed to you stack, side by side otherwise (M1, the SummaryFigure split)', async () => {
    const flat = () =>
      StyleSheet.flatten(
        within(screen.getByTestId('debts-owed')).getByTestId('summary-figure-split').props['style'],
      ) as ViewStyle; // flatten returns the merged style object
    await show();
    expect(flat().flexDirection).toBe('row');
    mockLargeText = true;
    await show();
    expect(flat().flexDirection).toBeUndefined();
    const owed = screen.getByTestId('debts-owed');
    expect(within(owed).getByText('₹1,500')).toBeTruthy();
    expect(within(owed).getByText('₹700')).toBeTruthy();
  });

  it('D-B, P5-L2: when people owe you more than you owe, it says "Owed to you, net" with the figure positive', async () => {
    await createDebt(seed.userId, 2000, 'trip', riya, '2026-11-10T10:00:00', 'Lend');
    await show();
    const owed = screen.getByTestId('debts-owed');
    // Riya owes you 2,700; you owe 1,500 on the card. Net: 1,200 owed to you.
    expect(within(owed).getByText(/^Owed to you, net · today, /)).toBeTruthy();
    expect(within(owed).getByText('₹1,200')).toBeTruthy();
    expect(within(owed).queryByText('−₹1,200')).toBeNull();
  });

  it('Owed today with its two parts, then owed accounts and people under the owner’s headings', async () => {
    await createAccount(seed.userId, {
      name: 'Bike loan',
      type: 'loan',
      openingBalance: -20_000,
      openingDate: null,
      icon: 'hand-coins',
      color: '',
    });
    await show();
    // P5-J3: Settle up is for people only.
    expect(screen.getByTestId('swipe-Bike loan').props['accessibilityActions']).toEqual([]);
    // You owe 1,500 on the card and 20,000 on the loan; Riya owes you 700. Owed: 21,500 less 700.
    const owed = screen.getByTestId('debts-owed');
    // P5-L2, D-B: the label says which way; the figure is positive.
    expect(within(owed).getByText(/^You owe, net · today, /)).toBeTruthy();
    expect(within(owed).getByText('₹20,800')).toBeTruthy();
    expect(within(owed).getByText('₹21,500')).toBeTruthy();
    expect(within(owed).getByText('₹700')).toBeTruthy();
    // P5-D1: the split says it; no sentence that asks the reader to subtract.
    expect(screen.queryByText('debtsTab.owedSentence')).toBeNull();
    expect(screen.getByText('accounts.headCards')).toBeTruthy();
    expect(screen.getByText('you owe ₹1,500')).toBeTruthy();
    expect(screen.getByText('accounts.headLoans')).toBeTruthy();
    expect(screen.getByText('you owe ₹20,000')).toBeTruthy();
    expect(screen.getByText('Friends')).toBeTruthy();
    expect(screen.getByText('owed to you ₹700')).toBeTruthy();
    expect(screen.getByText('Amex')).toBeTruthy();
    expect(screen.getByText('Bike loan')).toBeTruthy();
    // What is held is the Money tab's: the bank and the fund are not here.
    expect(screen.queryByText('HDFC')).toBeNull();
    expect(screen.queryByText('Index fund')).toBeNull();
    expect(screen.queryByText('debtsTab.noNetWorth')).toBeNull();
    // No Pay bill buttons: a bill is paid from the card's own screen (Move).
    expect(screen.queryByText('accounts.payBill')).toBeNull();
  });

  it('reads people as Net worth does: a row dated after today is not owed today (NEW-17)', async () => {
    // A restore can bring a row dated later; every add form caps the day at today.
    const later = await createDebt(seed.userId, 500, 'later', riya, `${todayIsoDay()}T10:00:00`, 'Lend');
    await database.write(async () => {
      const row = await database.get<Debt>('debts').find(later);
      await row.update(d => {
        d.date = `${shiftIsoDay(todayIsoDay(), 2)}T10:00:00`;
      });
    });
    await show();
    // You owe 1,500 on the card; Riya owes you 700 today (the 500 is not yet). Owed: 1,500 less 700.
    const owed = screen.getByTestId('debts-owed');
    expect(within(owed).getByText('₹800')).toBeTruthy();
    expect(within(owed).getByText('₹700')).toBeTruthy();
  });

  it('a card’s line is its next repeating bill', async () => {
    await createRule(
      seed.userId,
      {
        target: 'transfer',
        title: 'Card bill',
        categoryId: '',
        accountId: seed.bank,
        toAccountId: seed.card,
        amount: 500,
        cadence: 'monthly',
        interval: 1,
        startDate: shiftIsoDay(todayIsoDay(), 5),
        endDate: null,
        remindDaysBefore: null,
      },
      todayIsoDay(),
    );
    await show();
    // P5-D1: the Cards heading already says "you owe".
    expect(screen.getByText(/^Bill ₹500 · /)).toBeTruthy();
    expect(screen.queryByText(/^You owe · Bill/)).toBeNull();
  });

  it('D11: an overdue bill carries an amber "Needs you" tag; its line only says when it was due', async () => {
    await createRule(
      seed.userId,
      {
        target: 'transfer',
        title: 'Card bill',
        categoryId: '',
        accountId: seed.bank,
        toAccountId: seed.card,
        amount: 500,
        cadence: 'monthly',
        interval: 1,
        startDate: shiftIsoDay(todayIsoDay(), -3),
        endDate: null,
        remindDaysBefore: null,
      },
      shiftIsoDay(todayIsoDay(), -3),
    );
    const colors = await themeColors();
    await show();
    expect(screen.getByText(/^Bill was due \S+ \S+$/)).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByText('Needs you').props['style']).color).toBe(colors.onInk);
    expect(StyleSheet.flatten(screen.getByTestId('row-tag').props['style']).backgroundColor).toBe(colors.attention);
    // Not by colour alone, and not lost to a screen reader: the row's name says it.
    expect(screen.getByLabelText(/^Amex, Bill was due .*, Needs you, /)).toBeTruthy();
  });

  // F160: the row and the card's own screen agree (nextMoveOverdue reads no balance).
  it('tags an overdue card bill as needing you even when the card owes nothing yet', async () => {
    const visa = await createAccount(seed.userId, {
      name: 'Visa',
      type: 'card',
      openingBalance: 0,
      openingDate: null,
      icon: 'credit-card',
      color: '',
    });
    await createRule(
      seed.userId,
      {
        target: 'transfer',
        title: 'Visa bill',
        categoryId: '',
        accountId: seed.bank,
        toAccountId: visa,
        amount: 500,
        cadence: 'monthly',
        interval: 1,
        startDate: shiftIsoDay(todayIsoDay(), -3),
        endDate: null,
        remindDaysBefore: null,
      },
      shiftIsoDay(todayIsoDay(), -3),
    );
    await show();
    expect(screen.getByLabelText(/^Visa, Bill was due .*, Needs you, /)).toBeTruthy();
  });

  // F122, ruling A7: an opening balance is not a check, as the card's own screen says.
  it('says Never checked for an owed account with only an opening balance', async () => {
    await createAccount(seed.userId, {
      name: 'Bike loan',
      type: 'loan',
      openingBalance: -20_000,
      openingDate: todayIsoDay(),
      icon: 'hand-coins',
      color: '',
    });
    await show();
    expect(screen.getByLabelText(/^Bike loan, accounts\.neverChecked, /)).toBeTruthy();
  });

  // F127, ruling C31: what you owe and what you are owed cancel out.
  it('uses a neutral net label when what you owe and what you are owed cancel out', async () => {
    await createDebt(seed.userId, 800, 'trip', riya, '2026-11-10T10:00:00', 'Lend');
    await show();
    const owed = screen.getByTestId('debts-owed');
    expect(within(owed).getByText(/^Nothing owed, net · today, /)).toBeTruthy();
    expect(within(owed).queryByText(/^You owe, net/)).toBeNull();
  });

  it('D12: a card in credit under the same heading as a card you owe on says which way, under its amount', async () => {
    const visa = await createAccount(seed.userId, {
      name: 'Visa',
      type: 'card',
      openingBalance: 200,
      openingDate: null,
      icon: 'credit-card',
      color: '',
    });
    await show();
    expect(within(screen.getByTestId(`debts-a:${visa}`)).getByText('owes you')).toBeTruthy();
    expect(within(screen.getByTestId(`debts-a:${seed.card}`)).getByText('you owe')).toBeTruthy();
  });

  it('D18: nothing yet names cards, loans and people, and Add opens the form on Owed', async () => {
    await emptyBook();
    await show();
    const empty = screen.getByTestId('empty-state');
    expect(within(empty).getByText('debtsTab.emptyPro')).toBeTruthy();
    await fireEvent.press(within(empty).getByRole('button', {name: 'common.add'}));
    expect(navigate).toHaveBeenLastCalledWith('AccountFormScreen', {side: 'owed'});
  });

  it('the plus opens the add form on Owed; a row opens its account screen', async () => {
    await show();
    await fireEvent.press(screen.getByLabelText('debts.addToDebts'));
    expect(navigate).toHaveBeenLastCalledWith('AccountFormScreen', {side: 'owed'});
    expect(showSheet).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Riya'));
    expect(navigate).toHaveBeenLastCalledWith('AccountScreen', {debtorId: riya});
    await fireEvent.press(screen.getByText('Amex'));
    expect(navigate).toHaveBeenLastCalledWith('AccountScreen', {accountId: seed.card});
  });
});

// B10, F109b (manual 2026-12, A-305 DEBT-025): after midnight the tab kept "today, 6 Dec" (and a bill's
// "Needs you" of yesterday) until another tab was opened.
it('moves its "today" to the new day at midnight with the tab open', async () => {
  const {formatDisplayDate} =
    require('../../../../../src/platform/dateFormat') as typeof import('../../../../../src/platform/dateFormat');
  // Only Date and setTimeout are faked: the midnight timeout is one. Faking the rest (frames,
  // setImmediate, nextTick) never let the screen's act() settle, and the run hung.
  jest.useFakeTimers({
    now: new Date(2026, 11, 6, 23, 59, 0),
    advanceTimers: true,
    doNotFake: [
      'setInterval',
      'clearInterval',
      'setImmediate',
      'clearImmediate',
      'nextTick',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'hrtime',
      'performance',
    ],
  });
  try {
    await show();
    const people = () => screen.getByTestId('debts-people');
    expect(
      within(people()).getByText(`With people · today, ${formatDisplayDate('2026-12-06', 'dayMonth')}`),
    ).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(2 * 60_000);
    });
    expect(
      within(people()).getByText(`With people · today, ${formatDisplayDate('2026-12-07', 'dayMonth')}`),
    ).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});
