/**
 * Home's plus (round three, the thesis): the add form opens on Spent, and
 * one switch at the top turns it into Money in, in place of the screen. Not
 * offered when the quick-add sheet handed over what was typed.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import {AddTransactionsScreen} from '../../../../../src/features/spending/screens/AddTransactionsScreen';
import {setQuickAddDraft} from '../../../../../src/ui/quickAddDraft';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
const mockReplace = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useNavigation: () => ({replace: mockReplace}),
}));

beforeEach(async () => {
  await seedAccounts();
  mockReplace.mockClear();
});

it('opens on Spent; Money in replaces it with the money-in form', async () => {
  await renderInApp(<AddTransactionsScreen />);
  const [spent, moneyIn] = screen.getAllByRole('tab');
  expect(spent?.props['accessibilityState']).toEqual(expect.objectContaining({selected: true}));
  await fireEvent.press(screen.getByText('money.received'));
  expect(moneyIn).toBeTruthy();
  expect(mockReplace).toHaveBeenCalledWith('AddIncomeScreen', {});
});

it('pressing Spent again does nothing', async () => {
  await renderInApp(<AddTransactionsScreen />);
  await fireEvent.press(screen.getByText('transaction.kindSpent'));
  expect(mockReplace).not.toHaveBeenCalled();
});

it('no switch when the quick-add sheet already chose Spent and handed over a draft', async () => {
  setQuickAddDraft({title: 'Tea', amount: '20', categoryId: ''});
  await renderInApp(<AddTransactionsScreen />);
  expect(screen.queryByText('money.received')).toBeNull();
});
