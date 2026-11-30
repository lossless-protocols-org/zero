/**
 * Home's way into Coming up (REC-4, QA 2026-11-23). With Pro, the "Coming
 * up" heading opens the Coming up screen, and it stays on Home while the
 * user has any rule, even when nothing is due before the month ends (a
 * paused rule, a rule whose next day is next month): that screen is the only
 * place a rule is resumed or edited. Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import {HomeScreen} from '../../../../../src/features/spending/screens/HomeScreen';
import {setRulePaused} from '../../../../../src/data/services/recurringService';
import {navigate} from '../../../../../src/platform/navigationUtils';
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

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  jest.mocked(navigate).mockClear();
  await act(async () => setEntitlement({state: 'lifetime'}));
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

it('with no rule at all, Home shows no Coming up heading', async () => {
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
  expect(heading()).toBeNull();
});

// iOS walk 2026-11-29 (IOS-7): at the largest text size the heading read "Coming up · not yet
// happened₹0": the label filled the row and the amount touched it. Jest has no layout, so this pins
// the row's parts: a gap between them, and a label that wraps rather than pushing into the amount.
it('IOS-7 the Coming up heading keeps a gap before its amount, and its label wraps', async () => {
  await seedRule(seed, {title: 'Gym', startDate: '2099-01-01'});
  await renderInApp(<HomeScreen />);
  await settle();
  await settle();
  const button = heading();
  const flat = (style: unknown) => StyleSheet.flatten(style as StyleProp<ViewStyle>) ?? {}; // a host style prop
  expect(flat(button?.props['style']).gap).toBeGreaterThan(0);
  const label = screen.getByText('home.comingUpHeading');
  expect(label.props['numberOfLines']).toBeUndefined();
  expect(flat(label.props['style']).flexShrink).toBe(1);
});
