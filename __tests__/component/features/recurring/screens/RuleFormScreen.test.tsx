/**
 * Adding and editing a recurring rule (3.0 Pro, P9): a rule is saved with
 * what was set, and the producers run at once; the first rule with a
 * reminder asks for the permission (never earlier), and a refusal is said
 * once; an edit sends only what changed; pause and delete act after asking.
 * Real LokiJS database; the reminders module is a stand-in.
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import {RuleFormScreen} from '../../../../../src/features/recurring/screens/RuleFormScreen';
import {getRuleById, getRules} from '../../../../../src/data/services/recurringService';
import {goBack} from '../../../../../src/platform/navigationUtils';
import * as reminders from '../../../../../src/pro/reminders';
import * as producers from '../../../../../src/pro/producers';
import {remindersAskedPreference} from '../../../../../src/platform/proNotices';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {seedRule} from '../../../../harness/recurringSeed';
import {renderInApp, themeColors} from '../../../../harness/render';
import {createCategory} from '../../../../../src/data/services/categoryService';
import {store} from '../../../../../src/store/store';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {createExpense} from '../../../../../src/data/services/expenseService';
import {todayIsoDay} from '../../../../../src/domain/dates';

let mockParams: {ruleId?: string} | undefined;
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: mockParams}),
}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  remindersAskedPreference.set(false);
  resetDialogs();
  jest.mocked(goBack).mockClear();
  jest.spyOn(producers, 'rerunProducers').mockResolvedValue(undefined);
  jest.spyOn(reminders, 'reminderPermission').mockResolvedValue('undetermined');
  jest.spyOn(reminders, 'requestReminderPermission').mockResolvedValue('granted');
});
afterEach(() => jest.restoreAllMocks());

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async (params?: {ruleId?: string}) => {
  mockParams = params;
  await renderInApp(<RuleFormScreen />);
  await settle();
};

it('adds an expense rule, runs the producers, and asks nothing when there is no reminder', async () => {
  await show();
  await fireEvent.changeText(screen.getByPlaceholderText('recurring.titlePlaceholder'), 'Gym');
  await fireEvent.changeText(screen.getByLabelText('recurring.amountLabel'), '999');
  await fireEvent.press(screen.getByText('Snacks'));
  await fireEvent.press(screen.getByRole('button', {name: 'recurring.add'}));
  await settle();
  expect((await getRules(seed.userId)).map(r => [r.title, r.amount, r.categoryId, r.accountId])).toEqual([
    ['Gym', 999, seed.snacks, seed.cash],
  ]);
  expect(producers.rerunProducers).toHaveBeenCalled();
  expect(reminders.requestReminderPermission).not.toHaveBeenCalled();
  expect(goBack).toHaveBeenCalled();
});

it('the first rule with a reminder asks for the permission; a refusal is said', async () => {
  jest.mocked(reminders.requestReminderPermission).mockResolvedValue('denied');
  await show();
  await fireEvent.changeText(screen.getByPlaceholderText('recurring.titlePlaceholder'), 'Rent');
  await fireEvent.changeText(screen.getByLabelText('recurring.amountLabel'), '18000');
  await fireEvent.press(screen.getByText('Snacks'));
  await fireEvent.press(screen.getByText('recurring.remindSameDay'));
  await fireEvent.press(screen.getByRole('button', {name: 'recurring.add'}));
  await settle();
  expect(reminders.requestReminderPermission).toHaveBeenCalledTimes(1);
  expect(dialogsSaid()).toEqual(['info: recurring.permissionOff']);
  const [rule] = await getRules(seed.userId);
  expect(rule?.remindDaysBefore).toBe(0);
  // Saved again (Android cannot tell "no" from "never asked"): not asked again, not explained again.
  await show({ruleId: rule?.id});
  await fireEvent.changeText(screen.getByDisplayValue('Rent'), 'House rent');
  await fireEvent.press(screen.getByText('common.update'));
  await settle();
  expect(reminders.requestReminderPermission).toHaveBeenCalledTimes(1);
  expect(dialogsSaid()).toEqual(['info: recurring.permissionOff']);
});

// CU2 (design audit 2026-12): the form names the kinds as the list and its rows do, one map.
it('offers the kinds in the list’s own words: Spent, Money in, Move', async () => {
  await show();
  for (const kind of ['recurring.kindSpent', 'recurring.kindIn', 'recurring.kindMove']) {
    expect(screen.getByRole('radio', {name: kind})).toBeTruthy();
  }
  expect(screen.queryByText('recurring.targetExpense')).toBeNull();
});

it('a rule that varies has no amount; a transfer needs two different accounts', async () => {
  await show();
  await fireEvent.press(screen.getByText('recurring.kindMove'));
  await fireEvent.changeText(screen.getByPlaceholderText('recurring.titlePlaceholder'), 'SIP');
  await fireEvent.press(screen.getByText('recurring.varies'));
  await fireEvent.press(screen.getByRole('button', {name: 'recurring.add'}));
  await settle();
  const [sip] = await getRules(seed.userId);
  expect(sip).toMatchObject({target: 'transfer', amount: null, categoryId: '', accountId: seed.cash});
  expect(sip?.toAccountId).not.toBe(seed.cash);
});

it('an edit sends only what changed; pause and delete act', async () => {
  const id = await seedRule(seed, {remindDaysBefore: 2});
  await show({ruleId: id});
  expect(screen.getByDisplayValue('Rent')).toBeTruthy();
  await fireEvent.changeText(screen.getByDisplayValue('Rent'), 'House rent');
  await fireEvent.press(screen.getByText('common.update'));
  await settle();
  expect(await getRuleById(id)).toMatchObject({title: 'House rent', amount: 18000, remindDaysBefore: 2});
  await show({ruleId: id});
  await fireEvent.press(screen.getByText('recurring.pause'));
  await settle();
  expect((await getRuleById(id))?.status).toBe('paused');
  const colors = await themeColors(); // before show: it renders, and would replace the screen
  await show({ruleId: id});
  // F25: Delete is the form's last thing, a danger text button (as on Move, Money in, Refund).
  expect(screen.getByRole('button', {name: 'recurring.delete'})).toBeTruthy();
  expect(screen.getByText('recurring.delete')).toHaveStyle({color: colors.danger});
  await fireEvent.press(screen.getByText('recurring.delete'));
  await settle();
  expect(dialogsSaid()).toContain('warning: recurring.deleteConfirm');
  expect(await getRuleById(id)).toBeNull();
});

// CU1 (design audit 2026-12): "every N" is a Stepper, its buttons named in words with the unit.
it('every N months is set with Fewer and More, and Fewer is disabled at 1', async () => {
  await show();
  expect(screen.getByLabelText('recurring.fewerMonths')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('recurring.moreMonths'));
  await fireEvent.press(screen.getByText('recurring.cadenceWeekly'));
  expect(screen.getByLabelText('recurring.moreWeeks')).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText('recurring.titlePlaceholder'), 'Gym');
  await fireEvent.changeText(screen.getByLabelText('recurring.amountLabel'), '999');
  await fireEvent.press(screen.getByText('Snacks'));
  await fireEvent.press(screen.getByRole('button', {name: 'recurring.add'}));
  await settle();
  const [rule] = await getRules(seed.userId);
  expect(rule).toMatchObject({cadence: 'weekly', interval: 2});
});

/**
 * CU8 (design audit 2026-12): the whole category grid pushed End, Remind and
 * Save below the fold. The form offers the five most used, then More (the
 * CategoryQuickPick Add spent uses), and Save is pinned under the form.
 */
describe('CU8: the category is a quick pick and Save is pinned', () => {
  const sixMore = async () => {
    const ids: string[] = [];
    for (const name of ['Rent', 'Fuel', 'Books', 'Gym', 'Phone', 'Tea']) {
      ids.push(await createCategory(name, seed.userId, 'tag', '#222222', 'expense'));
    }
    await createCategory('Salary', seed.userId, 'tag', '#333333', 'income');
    await store.dispatch(fetchCategories());
    return ids;
  };

  it('shows five, most used first, and More opens the rest; the one picked there is saved', async () => {
    const ids = await sixMore();
    // Tea was used most lately: it leads the chips.
    await createExpense(seed.userId, 'Chai', 20, '', ids[5] ?? '', `${todayIsoDay()}T09:00:00`);
    await show();
    expect(screen.getByText('Tea')).toBeTruthy();
    expect(screen.queryByText('Phone')).toBeNull();
    expect(screen.queryByText('Salary')).toBeNull();
    await fireEvent.press(screen.getByRole('button', {name: 'transaction.moreCategories'}));
    await fireEvent.press(screen.getByText('Phone'));
    await fireEvent.changeText(screen.getByPlaceholderText('recurring.titlePlaceholder'), 'Mobile plan');
    await fireEvent.changeText(screen.getByLabelText('recurring.amountLabel'), '299');
    await fireEvent.press(screen.getByRole('button', {name: 'recurring.add'}));
    await settle();
    const [rule] = await getRules(seed.userId);
    expect(rule?.categoryId).toBe(ids[4]);
  });

  it('an income rule offers income categories only', async () => {
    await sixMore();
    await show();
    await fireEvent.press(screen.getByText('recurring.kindIn'));
    expect(screen.getByText('Salary')).toBeTruthy();
    expect(screen.queryByText('Snacks')).toBeNull();
  });

  it('Save sits under the form, outside what scrolls', async () => {
    await show();
    const footer = screen.getByTestId('form-footer');
    expect(within(footer).getByRole('button', {name: 'recurring.add'})).toBeTruthy();
  });
});

/** manual-2026-12 F142 (B21): Add was off with nothing said. */
it('says why Add is off, over the button, from a new form to an amount of 0', async () => {
  await show();
  const add = () => screen.getByRole('button', {name: 'recurring.add'}).props['accessibilityState'];
  expect(screen.getByText('recurring.needName')).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText('recurring.titlePlaceholder'), 'Gym');
  expect(screen.getByText('recurring.needAmount')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('recurring.amountLabel'), '0');
  // Under the field and over the button.
  expect(screen.getAllByText('Amount must be at least 0.01.')).toHaveLength(2);
  expect(add()).toMatchObject({disabled: true});
  await fireEvent.changeText(screen.getByLabelText('recurring.amountLabel'), '500');
  expect(screen.getByText('transaction.pickCategory')).toBeTruthy();
  await fireEvent.press(screen.getByText('Snacks'));
  expect(add()).toMatchObject({disabled: false});
  expect(screen.queryByText('transaction.pickCategory')).toBeNull();
});

/** manual-2026-12 F42, ruling C9: the off state is said on the Reminder field, every visit. */
it('says reminders are off on the Reminder field while notifications are off for zero', async () => {
  jest.mocked(reminders.reminderPermission).mockResolvedValue('denied');
  remindersAskedPreference.set(true); // asked on an earlier save
  await show();
  expect(screen.queryByText('recurring.permissionOff')).toBeNull(); // no reminder chosen
  await fireEvent.press(screen.getByText('recurring.remindSameDay'));
  expect(screen.getByText('recurring.permissionOff')).toBeTruthy();
});

it('says nothing on the Reminder field when reminders were never asked for', async () => {
  await show();
  await fireEvent.press(screen.getByText('recurring.remindSameDay'));
  expect(screen.queryByText('recurring.permissionOff')).toBeNull();
});

// Audit 2026-12-24 (B175, B168): a rule deleted behind its form says so; an ended rule offers no Pause.
it('a rule that no longer exists says so in place of an empty form', async () => {
  await show({ruleId: 'gone'});
  expect(screen.getByText('common.recordMissing')).toBeTruthy();
  expect(screen.queryByText('common.update')).toBeNull();
});

it('an ended rule has no Pause, only Delete', async () => {
  const id = await seedRule(seed, {cadence: 'everyNDays', endDate: '2026-11-01'}, '2026-11-02');
  await show({ruleId: id});
  expect(screen.getByText('recurring.delete')).toBeTruthy();
  expect(screen.queryByText('recurring.pause')).toBeNull();
  expect(screen.queryByText('recurring.resume')).toBeNull();
});
