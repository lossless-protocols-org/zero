/**
 * Home's top (design audit 2026-12, Phase 3). D-E (P4-H3, P5-T3): no avatar;
 * the greeting is back (owner walk 2026-12-12) as a quiet line, not the title; the month is the screen's title, a PeriodTitle named with
 * the full month that opens the picker. H4, P4-H1, P5-H1: one SummaryFigure,
 * "Spent" over the month's figure, no card (D-C, P4-C5). H11 (D-D, which the
 * owner ruled over P5-H2's money-in condition): the Value change / Check gap
 * line shows only when one of them is not zero, money in or not. Real LokiJS database.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {act, fireEvent, screen, waitFor, within} from '@testing-library/react-native';
import {HomeScreen} from '../../../../../src/features/spending/screens/HomeScreen';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import {createIncome} from '../../../../../src/data/services/incomeService';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import * as services from '../../../../harness/services';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderInApp} from '../../../../harness/render';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {formatMonthLabel, getMonthNames} from '../../../../../src/platform/dateFormat';
import {periodFor} from '../../../../../src/domain/period';
import {monthKeyNow} from '../../../../../src/pro/monthStart';
import {createRefund} from '../../../../../src/data/services/refundService';
import {store} from '../../../../../src/store/store';
import {setUserName} from '../../../../../src/store/slices/userNameSlice';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
// The swipe gesture is not under test: a row is its content (the gesture's mock timers outlive a test).
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => ({
  SwipeableRow: ({children}: {children: React.ReactNode}) => children,
}));

// Jest's window says fontScale 2, where the chevrons leave the title (PeriodTitle); the default size here.
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({width: 360, height: 800, scale: 2, fontScale: 1}),
}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  await act(async () => setEntitlement({state: 'subscribed'}));
});
afterEach(async () => {
  await act(async () => resetEntitlement());
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async () => {
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
};
const moneyIn = async (amount: number) => {
  const salary = await services.createCategory('Salary', seed.userId, 'wallet', '#224466', 'income');
  await createIncome(seed.userId, {categoryId: salary, amount, date: todayIsoDay(), note: ''});
};
const gapLine = () => screen.queryByTestId('home-gap-line');

// Owner walk 2026-12-12 (home r1) reverses D-E's greeting half: "Hello, <name>" is back, as a quiet line
// at the top of the list, never in the title slot (the month stays the title, as D-E ruled). With no
// name given (blank, or the stored placeholder "User") there is no greeting: never "Hello, User".
describe('the greeting', () => {
  afterEach(async () => {
    await act(async () => {
      store.dispatch(setUserName(''));
    });
    setMockTranslations({});
  });
  const named = async (name: string) => {
    setMockTranslations({'home.greeting': 'Hello, {{name}}'});
    await show();
    await act(async () => {
      store.dispatch(setUserName(name));
    });
  };

  it('says hello by the name the person gave', async () => {
    await named('Indranil');
    expect(screen.getByTestId('home-greeting')).toBeTruthy();
    expect(screen.getByText('Hello, Indranil')).toBeTruthy();
  });

  it.each(['', '   ', 'User'])('shows no greeting when no name was given (%j)', async name => {
    await named(name);
    expect(screen.queryByTestId('home-greeting')).toBeNull();
    expect(screen.queryByText(/^Hello,/)).toBeNull();
  });
});

it('D-E: no avatar; the title is the month, named in full, opening the picker', async () => {
  await show();
  const month = formatMonthLabel(periodFor(monthKeyNow(), 1));
  const title = screen.getByRole('button', {name: month});
  expect(title.props['accessibilityHint']).toBe('sheets.pickMonthHint');
  expect(screen.getByLabelText('home.previousMonth')).toBeTruthy();
});

it('H4, P5-H1: "Spent" over the month’s figure, one element for a screen reader', async () => {
  await show();
  expect(screen.getByText('home.spent')).toBeTruthy();
  expect(screen.getByLabelText(/^home\.spent, /)).toBeTruthy();
  // The old card's lines are gone: no count, no "Today:" (the meter says what is left today).
  expect(screen.queryByText('home.transactionCount')).toBeNull();
});

it('D-D: with Pro, money in and no gap at all, there is no Value change / Check gap line', async () => {
  await moneyIn(10_000);
  await show();
  await waitFor(() => expect(screen.getByText('money.receivedLine')).toBeTruthy());
  expect(gapLine()).toBeNull();
});

it('D-D: with money in and a gap of −300, the line says it', async () => {
  await moneyIn(10_000);
  // The bank held 5,000 (and 10,000 came in); counted today at 14,700: 300 the entries do not explain.
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 14_700, date: todayIsoDay(), note: ''});
  await show();
  await waitFor(() => expect(gapLine()).not.toBeNull());
  expect(screen.getByText('home.gapLineCheckGross')).toBeTruthy();
});

it('D-D over P5-H2: with no money in, a check gap of 500 still shows the line', async () => {
  // The bank held 5,000 and nothing came in; counted today at 4,500: a gap of 500.
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4500, date: todayIsoDay(), note: ''});
  await show();
  await waitFor(() => expect(gapLine()).not.toBeNull());
  expect(screen.queryByText('money.receivedLine')).toBeNull();
  expect(screen.getByText('home.gapLineCheckGross')).toBeTruthy();
});

it('D-D: with no money in and no gap at all, there is no line', async () => {
  await show();
  await settle();
  expect(gapLine()).toBeNull();
});

/**
 * H12 (design audit 2026-12): an empty month said "No transactions yet" with
 * nothing to do. The current month says how to start; a past month says it
 * had nothing, by name.
 */
it('H12: an empty month says how to start; a past one says it had nothing', async () => {
  setMockTranslations({'home.emptyPastMonth': 'Nothing in {{month}}'});
  try {
    await show();
    expect(screen.getByText('home.emptyMonth')).toBeTruthy();
    expect(screen.queryByText('emptyState.transactions')).toBeNull();
    await fireEvent.press(screen.getByLabelText('home.previousMonth'));
    await settle();
    expect(screen.getByText(/^Nothing in \S.+$/)).toBeTruthy();
    expect(screen.queryByText('home.emptyMonth')).toBeNull();
  } finally {
    setMockTranslations({});
  }
});

// Device pass 2026-12-06 (Moto free, a month whose only entry is a refund): Spent read "-₹50" with an ASCII
// hyphen; every other signed figure in the app writes "−" (U+2212).
it('a month with only a refund writes its negative Spent with a true minus sign', async () => {
  const [y, m] = [Number(todayIsoDay().slice(0, 4)), Number(todayIsoDay().slice(5, 7))];
  const earlier = m === 1 ? `${y - 1}-12-10` : `${y}-${String(m - 1).padStart(2, '0')}-10`;
  const lunch = await services.createExpense(seed.userId, 'Lunch', 130, '', seed.snacks, `${earlier}T10:00:00`);
  await createRefund(lunch, {amount: 50, date: `${todayIsoDay()}T10:00:00`, note: ''});
  await show();
  expect(screen.getByLabelText(/^home\.spent, −\u2060₹50$/)).toBeTruthy();
  expect(screen.queryByText(/-₹/)).toBeNull();
});

/**
 * F44, F45, F56 (manual 2026-12, A-007, A-008): an empty past month said
 * "Nothing in November 2026" and the copy chip "Copy Nov 2026 money in?" under
 * a title that reads "November". A month is named as its title names it: the
 * name alone this year, the short form another year.
 */
const lastMonth = () => {
  const key = monthKeyNow();
  const [y, m] = [Number(key.slice(0, 4)), Number(key.slice(5, 7))];
  const previous = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const period = periodFor(previous, 1);
  // As PeriodTitle shows it: the name alone this year, else "Nov 2025".
  const name = y === Number(previous.slice(0, 4)) ? getMonthNames()[Number(previous.slice(5, 7)) - 1] : undefined;
  return {key: previous, named: name ?? formatMonthLabel(period, 'monthYear')};
};

it('names an empty past month of this year as the title does, without the year', async () => {
  setMockTranslations({'home.emptyPastMonth': 'Nothing in {{month}}'});
  try {
    await show();
    await fireEvent.press(screen.getByLabelText('home.previousMonth'));
    await settle();
    expect(screen.getByText(`Nothing in ${lastMonth().named}`)).toBeTruthy();
  } finally {
    setMockTranslations({});
  }
});

it('names last month in the copy-money-in chip as the month title does', async () => {
  setMockTranslations({'money.sameAsLastMonth': 'Copy {{month}} money in?'});
  try {
    const salary = await services.createCategory('Salary', seed.userId, 'wallet', '#224466', 'income');
    await createIncome(seed.userId, {
      categoryId: salary,
      amount: 900,
      date: shiftIsoDay(`${lastMonth().key}-10`, 0),
      note: '',
    });
    await show();
    await waitFor(() => expect(screen.getByTestId('home-copy-income')).toBeTruthy());
    expect(screen.getByText(`Copy ${lastMonth().named} money in?`)).toBeTruthy();
  } finally {
    setMockTranslations({});
  }
});

// F97 (manual 2026-12, I-017): the + covered the last row's amount on iOS; the list's end now clears it.
it("pads the list end by the add button's height and offset", async () => {
  await services.createExpense(seed.userId, 'Shirt', 1999.99, '', seed.snacks, `${todayIsoDay()}T10:00:00`);
  await show();
  const clearance = screen.getByTestId('home-fab-clearance', {includeHiddenElements: true});
  // The button is 56 dp, 15 dp off the bottom (FabCorner); a row's room on top.
  expect(StyleSheet.flatten(clearance.props['style']).height).toBeGreaterThanOrEqual(56 + 15 + 16);
});

// F85 (manual 2026-12, A-091; ruling C25): Home's day headers open the day screen.
it('opens the day screen when a day header is tapped', async () => {
  const {navigate} =
    require('../../../../../src/platform/navigationUtils') as typeof import('../../../../../src/platform/navigationUtils');
  await services.createExpense(seed.userId, 'Shirt', 120, '', seed.snacks, `${todayIsoDay()}T10:00:00`);
  await show();
  await screen.findByText('Shirt');
  // The day's header, said as its day and its spend.
  // The button that holds the day's ₹120 and not the row's title.
  const day = screen
    .getAllByRole('button')
    .find(node => within(node).queryAllByText('₹120').length > 0 && within(node).queryByText('Shirt') === null);
  if (!day) {
    throw new Error('no day header to tap');
  }
  await fireEvent.press(day);
  expect(navigate).toHaveBeenLastCalledWith('EverydayTransactionScreen', {isDate: todayIsoDay()});
});
