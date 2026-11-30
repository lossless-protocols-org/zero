/**
 * Money in on the add form (canvas 2026-11-21, board a-add-in): note,
 * amount, date, then "Into" and Repeat with Pro, and what money in is.
 * Saving with a repeat makes one rule whose first occurrence is this entry.
 * Real LokiJS database, real form.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../../src/data/database/database';
import {IncomeEntry} from '../../../../../src/features/money/components/IncomeEntry';
import {getRules} from '../../../../../src/data/services/recurringService';
import {todayIsoDay} from '../../../../../src/domain/dates';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderInApp} from '../../../../harness/render';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/pro/producers', () => ({rerunProducers: jest.fn(async () => undefined)}));

afterEach(async () => {
  await act(async () => resetEntitlement());
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

it('without Pro: note, amount and date, what money in is, and no Into or Repeat', async () => {
  await seedAccounts();
  await renderInApp(<IncomeEntry />);
  await settle();
  expect(screen.getByText('money.noteLabel')).toBeTruthy();
  expect(screen.getByText('transaction.moneyInHint')).toBeTruthy();
  expect(screen.queryByText('transaction.intoLabel')).toBeNull();
  expect(screen.queryByTestId('repeat-line')).toBeNull();
});

it('with Pro, Into names the account, and Month saves a rule whose first occurrence is this money in', async () => {
  const seed = await seedAccounts();
  await act(async () => setEntitlement({state: 'lifetime'}));
  await renderInApp(<IncomeEntry />);
  await settle();
  expect(screen.getByText('transaction.intoLabel')).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText('money.notePlaceholder'), 'Salary');
  await fireEvent.changeText(screen.getByLabelText('transaction.amountLabel'), '150337');
  await fireEvent.press(screen.getByTestId('repeat-line'));
  await fireEvent.press(screen.getByLabelText('transaction.repeatMonth'));
  await fireEvent.press(screen.getByText('common.add'));
  await settle();
  const [rule] = await getRules(seed.userId);
  expect(rule).toMatchObject({target: 'income', title: 'Salary', amount: 150337, startDate: todayIsoDay()});
  expect(
    await database
      .get('incomes')
      .query(Q.where('recurring_id', rule?.id ?? ''))
      .fetchCount(),
  ).toBe(1);
});
