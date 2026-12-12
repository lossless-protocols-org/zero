/** The rule form's own rules (P9): what makes a rule savable, and the target switch. */
import {act, waitFor} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {useRuleForm} from '../../../../../src/features/recurring/hooks/useRuleForm';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {renderHookInApp} from '../../../../harness/render';
import {database} from '../../../../../src/data/database/database';
import {getRules} from '../../../../../src/data/services/recurringService';
import * as producers from '../../../../../src/pro/producers';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import {expenseDescriptionSchema} from '../../../../../src/i18n/validationSchema';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  jest.spyOn(producers, 'rerunProducers').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

it('an expense needs a name, an amount (or "varies") and a category', async () => {
  const {result} = await renderHookInApp(() => useRuleForm());
  await waitFor(() => expect(result.current.from?.id).toBe(seed.cash));
  expect(result.current.isValid).toBe(false);
  await act(async () => {
    result.current.setTitle('Gym');
    result.current.setCategoryId(seed.snacks);
  });
  expect(result.current.isValid).toBe(false);
  await act(async () => result.current.setVaries(true));
  expect(result.current.isValid).toBe(true);
  await act(async () => result.current.setEndDate('2020-01-01'));
  expect(result.current.isValid).toBe(false);
});

it('switching to a transfer drops the category and picks a second account; to money in clears the to', async () => {
  const {result} = await renderHookInApp(() => useRuleForm());
  await waitFor(() => expect(result.current.from?.id).toBe(seed.cash));
  await act(async () => result.current.setCategoryId(seed.snacks));
  await act(async () => result.current.setTarget('transfer'));
  expect(result.current.categories).toEqual([]);
  expect(result.current.to?.id).toBeDefined();
  expect(result.current.to?.id).not.toBe(seed.cash);
  await act(async () => result.current.setTarget('income'));
  expect(result.current.to).toBeUndefined();
});

/** manual-2026-12 F142 (B21): every reason Save is off is said, not only shown as a dead button. */
it('says why Save is off for an end before the start and the same From and To', async () => {
  const {result} = await renderHookInApp(() => useRuleForm());
  await waitFor(() => expect(result.current.from?.id).toBe(seed.cash));
  await act(async () => {
    result.current.setTitle('Gym');
    result.current.setAmount('500');
    result.current.setCategoryId(seed.snacks);
  });
  expect(result.current.whyOff).toBeNull();
  await act(async () => result.current.setEndDate('2020-01-01'));
  expect(result.current.whyOff).toBe('recurring.endBeforeStart');
  await act(async () => result.current.setEndDate(null));
  await act(async () => result.current.setTarget('transfer'));
  expect(result.current.whyOff).toBeNull();
  jest.spyOn(SheetManager, 'show').mockImplementation(async (_sheet, options) => {
    (options as {payload: {onSelect: (picked: string) => void}}).payload.onSelect(seed.cash); // the picker's own payload
    return undefined;
  });
  await act(async () => result.current.pickAccount('to'));
  expect(result.current.isValid).toBe(false);
  expect(result.current.whyOff).toBe('accounts.sameAccount');
});

/** manual-2026-12 I-456 (F83, C24): the reason over Save names the field the form shows, "Name", as the field's own error does. */
it('names the Name field, not Note, when the name is too long', async () => {
  const {result} = await renderHookInApp(() => useRuleForm());
  await waitFor(() => expect(result.current.from?.id).toBe(seed.cash));
  const long = 'x'.repeat(51);
  await act(async () => result.current.setTitle(long));
  expect(result.current.whyOff).toBe(expenseDescriptionSchema.issues(long, 'recurring.titleLabel')[0]?.message);
  expect(result.current.whyOff).not.toBe(expenseDescriptionSchema.issues(long)[0]?.message);
});

/** manual-2026-12 F144, ruling B4: one behaviour with the add form's Repeat (saveRepeating). */
it('treats a back-dated First on the same way the add form repeat does', async () => {
  const today = todayIsoDay();
  const {result} = await renderHookInApp(() => useRuleForm());
  await waitFor(() => expect(result.current.from?.id).toBe(seed.cash));
  await act(async () => {
    result.current.setTitle('Test');
    result.current.setAmount('10');
    result.current.setCategoryId(seed.snacks);
    result.current.setCadence('everyNDays');
    result.current.setStartPicker(`${shiftIsoDay(today, -3)}T09:00:00`);
  });
  await act(() => result.current.save());
  const rows = await database.get('expenses').query().unsafeFetchRaw();
  expect(rows.map(row => String((row as {date: string}).date).slice(0, 10)).sort()).toEqual([
    shiftIsoDay(today, -3),
    shiftIsoDay(today, -2),
    shiftIsoDay(today, -1),
    today,
  ]);
  const [rule] = await getRules(seed.userId);
  expect(rule).toMatchObject({startDate: shiftIsoDay(today, -3), nextRun: shiftIsoDay(today, 1)});
});

// B4 with "Amount varies": nothing can be written without an amount, so the back-dated days wait
// to be confirmed, oldest first, as any varying occurrence due does.
it('a back-dated varying rule writes nothing and waits on its first day', async () => {
  const today = todayIsoDay();
  const {result} = await renderHookInApp(() => useRuleForm());
  await waitFor(() => expect(result.current.from?.id).toBe(seed.cash));
  await act(async () => {
    result.current.setTitle('Power');
    result.current.setVaries(true);
    result.current.setCategoryId(seed.snacks);
    result.current.setCadence('everyNDays');
    result.current.setStartPicker(`${shiftIsoDay(today, -3)}T09:00:00`);
  });
  await act(() => result.current.save());
  expect(await database.get('expenses').query().fetchCount()).toBe(0);
  const [rule] = await getRules(seed.userId);
  expect(rule).toMatchObject({nextIndex: 0, nextRun: shiftIsoDay(today, -3)});
});
