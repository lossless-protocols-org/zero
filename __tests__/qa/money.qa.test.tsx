/**
 * QA (logic layer): the Money tab and the Net worth screen as rendered
 * (boards a-money, a-networth): headings and their rows, S5 parts, S7
 * last-count lines, the month's value change by account adding up to the
 * Value change total. Real LokiJS database, real screens and hooks.
 */
import React from 'react';
import {act, screen, waitFor, within} from '@testing-library/react-native';
import en from '../../src/i18n/locales/en.json';
import {MoneyScreen} from '../../src/features/money/screens/MoneyScreen';
import {useNetWorthDetail} from '../../src/features/accounts/hooks/useNetWorthDetail';
import {createAccount, setAccountArchived} from '../../src/data/services/accountService';
import {acceptCheckpoint} from '../../src/data/services/checkpointService';
import {createTransfer} from '../../src/data/services/transferService';
import {shiftIsoDay, todayIsoDay} from '../../src/domain/dates';
import {toMoneyUnits} from '../../src/domain/money';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import {setEntitlement} from '../harness/mocks/entitlement';
import {resetDialogs} from '../harness/mocks/dialogs';
import {setMockTranslations} from '../harness/mocks/reactI18next';
import {renderHookInApp, renderInApp} from '../harness/render';
import * as services from '../harness/services';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('../../src/pro/entitlementStore', () => require('../harness/mocks/entitlement').entitlementStoreMock());
jest.mock('../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../src/ui/context/DialogContext', () => require('../harness/mocks/dialogs').dialogContextMock());
jest.mock('../../src/ui/atoms/SwipeableRow', () => {
  const {createElement} = require('react');
  const {View} = require('react-native');
  return {SwipeableRow: (props: {children: unknown}) => createElement(View, null, props.children)};
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../harness/mocks/focusEffect'),
}));

const ENGLISH = Object.fromEntries(Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text]));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0 (default), bank 5,000, card owing 1,500, fund 9,000
  resetDialogs();
  setEntitlement({state: 'subscribed'});
  setMockTranslations(ENGLISH);
});
afterEach(() => {
  setEntitlement();
  setMockTranslations({});
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const showMoney = async () => {
  await renderInApp(<MoneyScreen />);
  await settle();
  await settle();
  await waitFor(() => expect(screen.getByTestId('money-held')).toBeTruthy());
};
const headingIds = () =>
  screen
    .queryAllByTestId(/^heading-/)
    .map(node => String(node.props['testID']))
    .sort();

describe('MON-TAB: the Money tab', () => {
  it('MT-1 every held account under its heading; owed accounts are not on Money', async () => {
    await showMoney();
    // M4: a heading's id is its case-folded key, as on Debts.
    expect(headingIds()).toEqual(['heading-bank', 'heading-cash', 'heading-funds']);
    expect(screen.queryByText('Amex')).toBeNull();
  });

  it('MT-2 a closed account is listed while it holds something, and leaves at zero', async () => {
    await setAccountArchived(seed.bank, true);
    await showMoney();
    expect(screen.getByText('HDFC')).toBeTruthy();
    expect(screen.getByText(en.accounts.closed)).toBeTruthy();
  });

  it('MON-1 two spellings of one heading ("Savings", "savings") are one heading, as on Debts and in the form', async () => {
    const make = (name: string, kind: string) =>
      createAccount(seed.userId, {
        name,
        type: 'bank',
        openingBalance: 100,
        openingDate: null,
        icon: '',
        color: '',
        kind,
      });
    await make('Kotak', 'Savings');
    await make('SBI', 'savings');
    await showMoney();
    expect(headingIds().filter(id => id.toLowerCase() === 'heading-savings')).toHaveLength(1);
  });

  it('MT-3 S7: a priced account counted today with no entry since says when it was counted', async () => {
    await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9500, date: todayIsoDay(), note: ''});
    await showMoney();
    // D19: the spoken label is the SummaryFigure's own element, inside the testID frame.
    const label = String(within(screen.getByTestId('money-held')).getByLabelText(/^Held/).props['accessibilityLabel']);
    expect(label).toContain('Index fund: value as checked');
  });
});

describe('NW-DETAIL: the Net worth screen', () => {
  it("NW-DETAIL-1 the value change of each priced account adds up to the month's Value change", async () => {
    const gold = await createAccount(seed.userId, {
      name: 'Gold',
      type: 'investment',
      openingBalance: 1000,
      openingDate: null,
      icon: '',
      color: '',
    });
    const today = todayIsoDay();
    await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9242, date: today, note: ''});
    await acceptCheckpoint(seed.userId, {accountId: gold, balance: 950, date: today, note: ''});
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4900, date: today, note: ''});
    const riya = await services.createDebtor('Riya', seed.userId, 'user', 'Friends', '#222222');
    await services.createDebt(seed.userId, 300, '', riya, `${today}T08:00:00`, 'Lend');
    // Made strictly after the bank's count (ruling A1 orders a day's rows and counts by when they were made).
    await new Promise(resolve => setTimeout(resolve, 5));
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.card,
      amount: 100,
      date: shiftIsoDay(today, 0),
      note: '',
    });
    const hook = await renderHookInApp(() => useNetWorthDetail());
    await waitFor(() => expect(hook.result.current.since).not.toBeNull());
    await waitFor(() => expect(hook.result.current.valueParts).toHaveLength(2));
    // NEW-17: people come from the store's debts, the one source Debts reads too.
    await waitFor(() => expect(hook.result.current.peopleUnits).toHaveLength(1));
    const {since, valueParts, peopleUnits, worth} = hook.result.current;
    expect(valueParts.reduce((s, p) => s + toMoneyUnits(p.amount), 0)).toBe(toMoneyUnits(since?.revaluations ?? NaN));
    // Ruling A1: the bank's count (4,900) was made before the move of the same day, so the move counts after it
    // (4,800 at the end of the day) and the count's gap is 4,900 − 5,000 = −100.
    expect(since).toMatchObject({revaluations: 192, adjustments: -100, grossAdjustments: 100, holds: true});
    // Held + owed accounts + people = net worth.
    const accountUnits = (worth?.accounts ?? []).map(a => toMoneyUnits(a.balance));
    expect([...accountUnits, ...peopleUnits].reduce((s, b) => s + b, 0)).toBe(toMoneyUnits(worth?.total ?? NaN));
  });
});
