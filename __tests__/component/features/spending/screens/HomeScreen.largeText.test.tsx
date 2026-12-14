/**
 * H1 (design audit 2026-12): at the largest text sizes the month label and
 * the month's figure shared one row, the label ate it ("December 20…") and
 * the figure shrank to nothing. Since D-E (Phase 3) the month is Home's
 * title (PeriodTitle) and the figure has its own line in a SummaryFigure, so
 * they never share a row. Above 1.3× the chevrons leave the title and the
 * picker changes the month; the Coming up heading stops growing at 1.5×.
 * Jest has no layout, so this pins what makes it. Real LokiJS database.
 */
import React from 'react';
import {act, screen} from '@testing-library/react-native';
import {HomeScreen} from '../../../../../src/features/spending/screens/HomeScreen';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {seedRule} from '../../../../harness/recurringSeed';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderInApp} from '../../../../harness/render';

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
const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  await act(async () => setEntitlement({state: 'subscribed'}));
});
afterEach(async () => {
  mockWindow.fontScale = 1;
  await act(async () => resetEntitlement());
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

it('at the default text size the title has its chevrons, and the figure is not in the title row', async () => {
  await renderInApp(<HomeScreen />);
  await settle();
  expect(screen.getByLabelText('home.previousMonth')).toBeTruthy();
  expect(screen.getByTestId('home-period')).not.toContainElement(screen.getByText('home.spent'));
});

// F78 (manual-2026-12, I-042): the chevrons left the title at 3× (pinned here); they now stay, so
// stepping a month is one tap at every text size, and the title still opens the picker.
// Owner walk 2026-12-12 (home r1): the Coming up heading (capped at 1.5×) is now a compact Row, whose
// title wraps in full at large text (no line cap) instead of stopping its growth.
it('at a 3× text size the chevrons stay beside the title that opens the picker, and the Coming up row wraps', async () => {
  mockWindow.fontScale = 3;
  await seedRule(seed, {title: 'Gym', startDate: '2099-01-01'});
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
  expect(screen.getByLabelText('home.previousMonth')).toBeTruthy();
  expect(screen.getByHintText('sheets.pickMonthHint')).toBeTruthy();
  expect(screen.getByText('home.comingUpHeading').props['numberOfLines']).toBeUndefined();
});

// F92 (manual 2026-12, A-101, I-113): at font 2.0 the copy-money-in chip grew past the screen's edges.
it('wraps the copy money-in chip inside the screen at large text', async () => {
  const {StyleSheet} = require('react-native') as typeof import('react-native');
  const {createIncome} =
    require('../../../../../src/data/services/incomeService') as typeof import('../../../../../src/data/services/incomeService');
  const {monthKeyNow} =
    require('../../../../../src/pro/monthStart') as typeof import('../../../../../src/pro/monthStart');
  const {shiftPeriodKey} =
    require('../../../../../src/domain/period') as typeof import('../../../../../src/domain/period');
  const {shiftIsoDay} = require('../../../../../src/domain/dates') as typeof import('../../../../../src/domain/dates');
  mockWindow.fontScale = 2;
  const salary = await seedSalary(seed);
  await createIncome(seed.userId, {
    categoryId: salary,
    amount: 900,
    date: shiftIsoDay(`${shiftPeriodKey(monthKeyNow(), -1)}-10`, 0),
    note: '',
  });
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
  const chip = screen.getByTestId('home-copy-income');
  // The chip may be no wider than the screen's column, and wraps its line rather than growing.
  expect(StyleSheet.flatten(chip.props['style'])).toMatchObject({maxWidth: '100%', flexWrap: 'wrap'});
  expect(StyleSheet.flatten(screen.getByText('money.sameAsLastMonth').props['style'])).toMatchObject({flexShrink: 1});
});

const seedSalary = (s: AccountsSeed) => {
  const services = require('../../../../harness/services') as typeof import('../../../../harness/services');
  return services.createCategory('Salary', s.userId, 'wallet', '#224466', 'income');
};
