/**
 * N-04: with what is owed and what is owed back equal, Money's bar read
 * "You owe, net ₹0", which says a direction that is not there. At exactly
 * zero it reads "Nothing owed, net". Real LokiJS database.
 */
import React from 'react';
import {act, screen, within} from '@testing-library/react-native';
import {MoneyScreen} from '../../../../../src/features/money/screens/MoneyScreen';
import {createDebt} from '../../../../../src/data/services/debtService';
import en from '../../../../../src/i18n/locales/en.json';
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
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {createElement} = require('react');
  const {View} = require('react-native');
  return {SwipeableRow: (props: {children: unknown}) => createElement(View, null, props.children)};
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async () => {
  await renderInApp(<MoneyScreen />);
  await settle();
  await settle();
};

beforeEach(() => {
  setEntitlement({state: 'subscribed'});
  setMockTranslations(Object.fromEntries(Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text])));
});
afterEach(() => {
  setEntitlement();
  setMockTranslations({});
});

it('N-04 owed and owed back equal: the bar says "Nothing owed, net", not "You owe, net"', async () => {
  const seed = await seedAccounts(); // the card owes 1,500
  const riya = await services.createDebtor('Riya', seed.userId, 'user', 'Friends', '#222222');
  await createDebt(seed.userId, 1500, 'lent', riya, '2026-11-08T10:00:00', 'Lend');
  await show();
  const bar = screen.getByTestId('held-owed-bar');
  expect(within(bar).getByText(/Nothing owed, net/)).toBeTruthy();
  expect(within(bar).queryByText(/You owe, net/)).toBeNull();
});

it('N-04 something owed still says which way', async () => {
  await seedAccounts();
  await show();
  expect(within(screen.getByTestId('held-owed-bar')).getByText(/You owe, net/)).toBeTruthy();
});
