/**
 * H-15: a person who updates from 2.8 and stays Free has lost nothing. 2.8
 * kept card and loan debts as tallies: a debtor whose type is "Credit Card"
 * or "Loan" (assets/jsons/defaultDebtAccounts.json). In 3.0 Free they are
 * still listed on the Debts tab, with their amounts, and still open; only
 * 3.0's own owed accounts are Pro. Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import {DebtsScreen} from '../../../../../src/features/money/screens/DebtsScreen';
import {createDebt} from '../../../../../src/data/services/debtService';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {seedAccounts} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
// The swipe needs the gesture runtime; the row's tap is what is checked.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {createElement} = require('react');
  const {View} = require('react-native');
  return {
    SwipeableRow: (props: {children: unknown; accessibilityLabel?: string; onPress?: () => void}) =>
      createElement(
        View,
        {accessible: true, accessibilityLabel: props.accessibilityLabel, onPress: props.onPress},
        props.children,
      ),
  };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

afterEach(() => {
  setMockTranslations({});
  setEntitlement();
});

it('H-15 free: a 2.8 "Credit Card" tally and a "Loan" tally are listed on Debts with what is owed, and open', async () => {
  const {userId} = await seedAccounts(); // also holds a 3.0 owed card account, "Amex": Pro's, never Free's
  const card = await services.createDebtor('HDFC Regalia', userId, 'credit-card', 'Credit Card', '#222222');
  const loan = await services.createDebtor('Bike loan', userId, 'landmark', 'Loan', '#333333');
  await createDebt(userId, 4200, 'statement', card, '2026-11-08T10:00:00', 'Borrow');
  await createDebt(userId, 18000, 'bike', loan, '2026-11-09T10:00:00', 'Borrow');
  setMockTranslations({'accounts.youOweLower': 'you owe {{amount}}'});
  setEntitlement(); // no Pro

  await renderInApp(<DebtsScreen />);
  await settle();
  await settle();

  expect(screen.getByText('HDFC Regalia')).toBeTruthy();
  expect(screen.getByText('Bike loan')).toBeTruthy();
  expect(screen.getAllByText(/4,200/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/18,000/).length).toBeGreaterThan(0);
  // What is owed on them counts in Free's "You owe".
  expect(within(screen.getByTestId('debts-people')).getByText(/22,200/)).toBeTruthy();
  // Nothing of Pro's is in the way: no owed-accounts block, no lock.
  expect(screen.queryByTestId('debts-owed')).toBeNull();
  expect(screen.queryByText('Amex')).toBeNull();
  await fireEvent.press(screen.getByText('HDFC Regalia'));
  expect(navigate).toHaveBeenLastCalledWith('IndividualDebtsScreen', {debtorId: card});
});
