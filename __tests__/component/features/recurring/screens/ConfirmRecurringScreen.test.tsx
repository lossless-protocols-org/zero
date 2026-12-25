/** Confirming an occurrence that varies (P9): the amount typed makes the entry on its day, once. */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {database} from '../../../../../src/data/database/database';
import {ConfirmRecurringScreen} from '../../../../../src/features/recurring/screens/ConfirmRecurringScreen';
import {getRuleById} from '../../../../../src/data/services/recurringService';
import * as producers from '../../../../../src/pro/producers';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {seedRule} from '../../../../harness/recurringSeed';
import {renderInApp} from '../../../../harness/render';
import {handlerOf} from '../../../../harness/handlers';
import * as services from '../../../../harness/services';
import {store} from '../../../../../src/store/store';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';

let mockParams = {ruleId: '', index: 0};
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({params: mockParams}),
}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

it('makes the entry with the typed amount and moves the rule on', async () => {
  jest.spyOn(producers, 'rerunProducers').mockResolvedValue(undefined);
  const seed = await seedAccounts();
  const id = await seedRule(seed, {title: 'Electricity', amount: null});
  mockParams = {ruleId: id, index: 0};
  await renderInApp(<ConfirmRecurringScreen />);
  await settle();
  expect(screen.getByRole('button', {name: 'common.add'})).toBeDisabled();
  // P4-H8, CU10: the first row is the rule itself, with the account it comes from.
  expect(screen.getByText('Electricity')).toBeTruthy();
  expect(screen.getByText('recurring.fromAccount')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('recurring.amountLabel'), '1234.5');
  // D-G: the button names the amount once one is typed.
  await fireEvent.press(screen.getByText('transaction.addAmount'));
  await settle();
  const rows = (await database.get('expenses').query().unsafeFetchRaw()) as Array<Record<string, unknown>>;
  expect(rows.map(r => [r['title'], r['amount'], r['recurring_id']])).toEqual([['Electricity', 1234.5, id]]);
  expect((await getRuleById(id))?.nextIndex).toBe(1);
  expect(goBack).toHaveBeenCalled();
});

it('a rule deleted elsewhere says so', async () => {
  mockParams = {ruleId: 'gone', index: 0};
  await renderInApp(<ConfirmRecurringScreen />);
  await settle();
  expect(screen.getByText('common.recordMissing')).toBeTruthy();
});

/** manual-2026-12 F140 (B21): an amount over the limit turned Add off with nothing said. */
it('says the most allowed when the amount is over the limit', async () => {
  const seed = await seedAccounts();
  mockParams = {ruleId: await seedRule(seed, {title: 'Spare', amount: null}), index: 0};
  await renderInApp(<ConfirmRecurringScreen />);
  await settle();
  expect(screen.queryByText(/^Amount cannot exceed/)).toBeNull(); // nothing said before typing
  await fireEvent.changeText(screen.getByLabelText('recurring.amountLabel'), '100000000001');
  expect(screen.getByText(/^Amount cannot exceed/)).toBeTruthy();
  expect(screen.getByRole('button', {name: 'common.add'})).toBeDisabled();
});

/** manual-2026-12 F121, ruling C30: a money-in rule with no note is called by its category. */
it('names an untitled money-in rule by its category', async () => {
  const seed = await seedAccounts();
  const salary = await services.createCategory('Salary', seed.userId, 'wallet', '#118811', 'income');
  await store.dispatch(fetchCategories());
  mockParams = {
    ruleId: await seedRule(seed, {target: 'income', title: '', categoryId: salary, amount: null}),
    index: 0,
  };
  await renderInApp(<ConfirmRecurringScreen />);
  await settle();
  expect(screen.getByText('Salary')).toBeTruthy();
});

// Audit 2026-12-24 (B116): the second of two taps in one frame is not sent, so it cannot be
// refused as stale and reported as a failed save.
it('two taps before the screen redraws make one entry and report no failure', async () => {
  jest.spyOn(producers, 'rerunProducers').mockResolvedValue(undefined);
  jest.mocked(goBack).mockClear();
  const seed = await seedAccounts();
  const id = await seedRule(seed, {title: 'Power', amount: null});
  mockParams = {ruleId: id, index: 0};
  await renderInApp(<ConfirmRecurringScreen />);
  await settle();
  await fireEvent.changeText(screen.getByLabelText('recurring.amountLabel'), '900');
  const press = handlerOf(screen.getByText('transaction.addAmount'), 'onPress');
  await act(async () => {
    press();
    press();
  });
  await settle();
  expect(await database.get('expenses').query().fetchCount()).toBe(1);
  expect(screen.queryByText('recurring.saveFailed')).toBeNull();
  expect(goBack).toHaveBeenCalledTimes(1);
});

/** Audit 2026-12-24 (B115): a move with no name has no category either; it is called by where it goes. */
it('names an untitled move by where it goes', async () => {
  const seed = await seedAccounts();
  mockParams = {
    ruleId: await seedRule(seed, {
      target: 'transfer',
      title: '',
      categoryId: '',
      accountId: seed.bank,
      toAccountId: seed.fund,
      amount: null,
    }),
    index: 0,
  };
  await renderInApp(<ConfirmRecurringScreen />);
  await settle();
  expect(screen.getByText('recurring.moveTo')).toBeTruthy();
});
