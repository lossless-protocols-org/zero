/**
 * Home's way into Coming up (REC-4, QA 2026-11-23; owner walk 2026-12-12). With
 * Pro, one compact row opens the Coming up screen (or the budget meter's "Bills
 * due" link, when it shows), and it stays on Home while the user has any rule,
 * even when nothing is due before the month ends (a paused rule, a rule whose
 * next day is next month): that screen is the only place a rule is resumed or
 * edited. Home lists no plan rows. Real LokiJS database. */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {HomeScreen} from '../../../../../src/features/spending/screens/HomeScreen';
import * as recurringService from '../../../../../src/data/services/recurringService';
import {setRulePaused} from '../../../../../src/data/services/recurringService';
import {todayIsoDay} from '../../../../../src/domain/dates';
import {monthKeyNow} from '../../../../../src/pro/monthStart';
import * as services from '../../../../harness/services';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {seedRule} from '../../../../harness/recurringSeed';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderInApp} from '../../../../harness/render';

/** The hatch is hidden from screen readers (it says nothing); the queries look for it anyway. */
const HIDDEN = {includeHiddenElements: true};

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
// The swipe gesture is not under test: a row is its content (the gesture's mock timers outlive a test).
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => ({
  SwipeableRow: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

// Jest's window says fontScale 2, where the chevrons leave the title (PeriodTitle); the default size here.
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({width: 360, height: 800, scale: 2, fontScale: 1}),
}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  jest.mocked(navigate).mockClear();
  await act(async () => setEntitlement({state: 'subscribed'}));
});
afterEach(async () => {
  await act(async () => resetEntitlement());
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const heading = () => screen.queryByTestId('home-coming-up');

it('REC-4 a paused rule, nothing due this month: the Coming up heading is still on Home and opens Coming up', async () => {
  const gym = await seedRule(seed, {title: 'Gym', startDate: '2099-01-01'});
  await setRulePaused(gym, true);
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
  const button = heading();
  expect(button).not.toBeNull();
  if (button) {
    await fireEvent.press(button);
  }
  expect(navigate).toHaveBeenLastCalledWith('RecurringScreen');
});

// Audit 2026-12-24 B147 (HOME-122): with nothing due the row draws no amount, and a screen reader said "…, ₹0".
it('with nothing due this month the row is spoken without a made-up amount', async () => {
  const gym = await seedRule(seed, {title: 'Gym', startDate: '2099-01-01'});
  await setRulePaused(gym, true);
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
  expect(heading()).toHaveProp('accessibilityLabel', 'home.comingUpHeading');
});

it('with no rule at all, Home shows no Coming up heading', async () => {
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
  expect(heading()).toBeNull();
});

// Owner walk 2026-12-12 (home r1): the heading, three dashed plan cards and "All coming up (n)" were
// too heavy. Home keeps one light way in: a single compact row, a plain card like the list's rows.
// It replaces IOS-7 and H20 (the heading's gap, wrap and 48 height); the Row pins its own wrap.
it('the way into Coming up is one compact card row, at least 48 tall, saying the bills still to come', async () => {
  await seedRule(seed, {title: 'Gym', startDate: '2099-01-01'});
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
  const flat = (style: unknown) => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop
  // Device feedback 2026-12-12: every card is one height, 52, so this row is no longer the compact 48.
  expect(flat(screen.getByTestId('home-coming-up-body').props['style']).minHeight).toBe(52);
  expect(flat(heading()?.props['style']).borderStyle).toBeUndefined();
  expect(screen.getByText('home.comingUpHeading')).toBeTruthy();
  expect(heading()?.props['accessibilityHint']).toBe('home.comingUpHint');
  // Owner walk 2026-12-12 (Coming up r2): bills still to come are planned, so the row wears the hatch.
  expect(within(heading()!).getByTestId('row-hatch', HIDDEN)).toBeTruthy(); // the row was found above
});

/**
 * NEW-9 (design audit 2026-12): Home read what is due twice per focus, once
 * for the budget meter (only with a budget) and once for the Coming up
 * heading, and the two could briefly disagree. One read now feeds both.
 */
it('reads what is due once per focus, for the meter and the way in together', async () => {
  await seedRule(seed, {title: 'Gym', startDate: todayIsoDay(), cadence: 'yearly', amount: 750}, todayIsoDay());
  await services.upsertBudget(seed.userId, 40_000, {kind: 'month', yearMonth: monthKeyNow()});
  const reads = jest.spyOn(recurringService, 'getDueThrough');
  try {
    await renderInApp(<HomeScreen />);
    await settle();
    await settle();
    // With a budget and bills still due, the meter's "Bills due" link is Home's way in (owner walk 2026-12-12).
    expect(screen.getByText(/^home\.meterBillsDue/)).toBeTruthy();
    expect(reads).toHaveBeenCalledTimes(1);
  } finally {
    reads.mockRestore();
  }
});

/**
 * H6 (design audit 2026-12): stepping back to a past month kept the current
 * month's rules, so the heading stayed with ₹0 on a month with nothing to come.
 */
it('a past month has no Coming up heading, even after the current month showed one', async () => {
  await seedRule(seed, {title: 'Gym', startDate: todayIsoDay(), cadence: 'yearly', amount: 750}, todayIsoDay());
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
  expect(heading()).not.toBeNull();
  // D-E: the month is the title, and its chevron steps back (it was the month card's action).
  await fireEvent.press(screen.getByLabelText('home.previousMonth'));
  await settle();
  expect(heading()).toBeNull();
});

/**
 * Owner walk 2026-12-12 (home r1): Home lists no plan rows. It replaces H5 (the first 3 rules folded,
 * then "All coming up (n)"), P5-H3 (a plan row's line) and C30 (an untitled rule's row on Home): the
 * list, with Paid and Skip, lives only on Coming up (RecurringScreen), which folds and names its rows.
 */
describe('Home keeps one light way into Coming up, and no list', () => {
  const daily = (title: string, amount: number) =>
    seedRule(seed, {title, startDate: todayIsoDay(), cadence: 'everyNDays', interval: 1, amount}, todayIsoDay());

  it('with four rules due, Home draws no plan rows and no "All coming up" row, only the one way in', async () => {
    for (const title of ['A', 'B', 'C', 'D']) {
      await daily(title, 1);
    }
    await renderInApp(<HomeScreen />);
    await settle();
    await settle();
    expect(screen.queryAllByTestId('coming-up-row')).toHaveLength(0);
    expect(screen.queryByTestId('home-coming-up-all')).toBeNull();
    expect(screen.queryByText('A')).toBeNull();
    const way = heading();
    expect(way).not.toBeNull();
    if (way) {
      await fireEvent.press(way);
    }
    expect(navigate).toHaveBeenLastCalledWith('RecurringScreen');
  });

  it('with a budget whose bills are still due, the meter\'s "Bills due" link is the one way in: no row', async () => {
    await daily('Milk', 40);
    await services.upsertBudget(seed.userId, 40_000, {kind: 'month', yearMonth: monthKeyNow()});
    await renderInApp(<HomeScreen />);
    await settle();
    await settle();
    expect(screen.getByText(/^home\.meterBillsDue/)).toBeTruthy();
    expect(heading()).toBeNull();
  });
});
