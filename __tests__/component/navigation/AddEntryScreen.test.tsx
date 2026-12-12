/**
 * Home's plus (owner walk 2026-12-12, Add round 1): one screen for Spent and
 * Money in. The bar is the standard back and title, the title following the
 * mode; the Spent / Money in switch is the first row of the body and swaps
 * the form in place, with no navigation. The amount, the day and the text
 * (Spent's title, Money in's note) carry across; the rest belongs to one side.
 */
import React from 'react';
import {Platform} from 'react-native';
import {fireEvent, screen} from '@testing-library/react-native';
import {AddIncomeScreen, AddTransactionsScreen} from '../../../src/navigation/AddEntryScreen';
import {setQuickAddDraft} from '../../../src/ui/quickAddDraft';
import {store} from '../../../src/store/store';
import {fetchCategories} from '../../../src/store/slices/categoryDataSlice';
import * as services from '../../harness/services';
import {seedAccounts} from '../../harness/accountsSeed';
import {renderInApp} from '../../harness/render';

jest.mock('react-i18next', () => require('../../harness/mocks/reactI18next'));
jest.mock('../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
// F100 (manual-2026-12): iOS draws a tab as a button in a tab bar (RN gives `tab` no UIKit trait).
const TAB_ROLE = Platform.OS === 'ios' ? 'button' : 'tab';

const mockNavigation = {replace: jest.fn(), navigate: jest.fn()};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../harness/mocks/focusEffect'),
  useNavigation: () => mockNavigation,
  useRoute: () => ({params: {}}),
  usePreventRemove: jest.fn(),
}));

beforeEach(async () => {
  const {userId} = await seedAccounts();
  await services.createCategory('Pay', userId, 'wallet', '#222222', 'income');
  await store.dispatch(fetchCategories());
  mockNavigation.replace.mockClear();
  mockNavigation.navigate.mockClear();
});

const tab = (name: string) => screen.getByRole(TAB_ROLE, {name});
const selected = (name: string): unknown => tab(name).props['accessibilityState'];
const amount = () => screen.getByLabelText('transaction.amountLabel');

it('opens on Spent: the bar names the form, the switch is in the body', async () => {
  await renderInApp(<AddTransactionsScreen />);
  expect(screen.getByRole('header', {name: 'transaction.addTitle'})).toBeTruthy();
  expect(selected('transaction.kindSpent')).toEqual(expect.objectContaining({selected: true}));
  // Not in the bar: the bar holds only the back box, the title and the empty trailing slot.
  expect(screen.getByTestId('app-bar')).not.toContainElement(tab('money.received'));
});

it('Money in swaps the form in place, carrying the amount, the day and the title', async () => {
  await renderInApp(<AddTransactionsScreen />);
  await fireEvent.changeText(amount(), '130');
  await fireEvent.changeText(screen.getByLabelText('transaction.titleOptionalLabel'), 'Salary');
  await fireEvent.press(screen.getByText('money.received'));
  expect(mockNavigation.replace).not.toHaveBeenCalled();
  expect(mockNavigation.navigate).not.toHaveBeenCalled();
  expect(screen.getByRole('header', {name: 'money.addTitle'})).toBeTruthy();
  expect(selected('money.received')).toEqual(expect.objectContaining({selected: true}));
  expect(amount().props['value']).toBe('130');
  // Spent's title becomes Money in's note; Spent's own fields are gone.
  expect(screen.getByLabelText('money.noteLabel').props['value']).toBe('Salary');
  expect(screen.queryByLabelText('transaction.titleOptionalLabel')).toBeNull();
  expect(screen.queryByText('transaction.categoryLabel')).toBeNull();
});

it('Spent swaps back, carrying the note into the title', async () => {
  await renderInApp(<AddIncomeScreen />);
  expect(screen.getByRole('header', {name: 'money.addTitle'})).toBeTruthy();
  await fireEvent.changeText(amount(), '40');
  await fireEvent.changeText(screen.getByLabelText('money.noteLabel'), 'Gift');
  await fireEvent.press(screen.getByText('transaction.kindSpent'));
  expect(screen.getByRole('header', {name: 'transaction.addTitle'})).toBeTruthy();
  expect(amount().props['value']).toBe('40');
  expect(screen.getByLabelText('transaction.titleOptionalLabel').props['value']).toBe('Gift');
});

it('pressing the mode already shown does nothing', async () => {
  await renderInApp(<AddTransactionsScreen />);
  await fireEvent.changeText(amount(), '75');
  await fireEvent.press(screen.getByText('transaction.kindSpent'));
  expect(screen.getByRole('header', {name: 'transaction.addTitle'})).toBeTruthy();
  expect(amount().props['value']).toBe('75');
});

it('no switch when the quick-add sheet already chose Spent and handed over a draft', async () => {
  setQuickAddDraft({title: 'Tea', amount: '20', categoryId: ''});
  await renderInApp(<AddTransactionsScreen />);
  expect(screen.queryByText('money.received')).toBeNull();
  expect(screen.getByRole('header', {name: 'transaction.addTitle'})).toBeTruthy();
});
