/**
 * The add form's Repeat (canvas 2026-11-21, boards a-add, a-add-repeat):
 * Pro only; what each choice says; the day after the entry's own; an end
 * day; and saving a repeating entry as one rule whose first occurrence is
 * the entry itself. Real LokiJS database.
 */
import {act, waitFor} from '@testing-library/react-native';
import {Q} from '@nozbe/watermelondb';
import {SheetManager} from 'react-native-actions-sheet';
import {database} from '../../../../src/data/database/database';
import {getRules} from '../../../../src/data/services/recurringService';
import {saveRepeating, useRepeat} from '../../../../src/ui/hooks/useRepeat';
import {todayIsoDay} from '../../../../src/domain/dates';
import {seedAccounts} from '../../../harness/accountsSeed';
import {renderHookInApp} from '../../../harness/render';
import {resetEntitlement, setEntitlement} from '../../../harness/mocks/entitlement';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/pro/entitlementStore', () =>
  require('../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../src/pro/producers', () => ({rerunProducers: jest.fn(async () => undefined)}));

afterEach(async () => {
  await act(async () => resetEntitlement());
});

it('does not exist without Pro', async () => {
  const {result} = await renderHookInApp(() => useRepeat('2026-11-22'));
  expect(result.current.shown).toBe(false);
  expect(result.current.repeats).toBe(false);
});

it('says Never until a choice, then the schedule and the next day after the entry’s own', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const {result} = await renderHookInApp(() => useRepeat('2026-11-22'));
  expect(result.current.shown).toBe(true);
  expect(result.current.summary).toBe('transaction.repeatNever');
  expect(result.current.next).toBeNull();
  await act(async () => result.current.setChoice('monthly'));
  expect(result.current.summary).toBe('transaction.repeatMonthlyOnTwo'); // the 22nd
  expect(result.current.short).toBe('recurring.monthly');
  expect(result.current.next).toBe('2026-12-22');
  expect(result.current.repeats).toBe(true);
  await act(async () => result.current.setChoice('weekly'));
  expect(result.current.next).toBe('2026-11-29');
  await act(async () => result.current.setChoice('yearly'));
  expect(result.current.next).toBe('2027-11-22');
});

it('saves one rule from the entry’s day; its first occurrence is the entry, linked, and later days stay a plan', async () => {
  const seed = await seedAccounts();
  const today = todayIsoDay();
  await saveRepeating(
    seed.userId,
    {target: 'expense', title: 'Netflix', categoryId: seed.snacks, accountId: seed.bank, amount: 199},
    {cadence: 'monthly', day: today, endDate: null},
  );
  const [rule, ...more] = await getRules(seed.userId);
  expect(more).toEqual([]);
  expect(rule).toMatchObject({title: 'Netflix', amount: 199, cadence: 'monthly', startDate: today, nextIndex: 1});
  await waitFor(async () =>
    expect(
      await database
        .get('expenses')
        .query(Q.where('recurring_id', rule?.id ?? ''))
        .fetchCount(),
    ).toBe(1),
  );
});

it('a save that fails part-way leaves nothing, so trying again makes one rule and one entry (audit low, 2026-11-29)', async () => {
  const seed = await seedAccounts();
  const today = todayIsoDay();
  const realBatch = database.batch.bind(database);
  let failed = false;
  // The write that makes the entry fails once (a full disk, a crash): the rule must not stay behind on its own.
  const batch = jest.spyOn(database, 'batch').mockImplementation((...records: Parameters<typeof database.batch>) => {
    const flat = records.flat(2) as Array<{table?: string} | null | false>; // batch takes records or arrays of them
    if (!failed && flat.some(record => record && record.table === 'expenses')) {
      failed = true;
      return Promise.reject(new Error('disk full'));
    }
    return realBatch(...records);
  });
  const save = () =>
    saveRepeating(
      seed.userId,
      {target: 'expense', title: 'Rent', categoryId: seed.snacks, accountId: seed.bank, amount: 18000},
      {cadence: 'monthly', day: today, endDate: null},
    );
  await expect(save()).rejects.toThrow('disk full');
  await save();
  batch.mockRestore();
  expect(await getRules(seed.userId)).toHaveLength(1);
  expect(await database.get('expenses').query().fetchCount()).toBe(1);
});

/**
 * F18 (design audit 2026-12): the end day is a row's picker. With none set it
 * opens the date picker from the next occurrence; with one set the picker
 * opens on it and offers "No end date", which clears it.
 */
describe('pickEnd', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sets an end from the picker, then the picker offers to clear it', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    const show = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
    const {result} = await renderHookInApp(() => useRepeat('2026-11-22'));
    await act(async () => result.current.setChoice('monthly'));

    await act(async () => result.current.pickEnd());
    const first = show.mock.calls[0]?.[1]?.payload;
    expect(first?.onClear).toBeUndefined();
    await act(async () => first?.onSelect?.(new Date('2027-03-01T00:00:00')));
    expect(result.current.endDate).toBe('2027-03-01');

    await act(async () => result.current.pickEnd());
    const second = show.mock.calls[1]?.[1]?.payload;
    expect(second?.selectedDate).toBe('2027-03-01T00:00:00');
    expect(second?.clearLabel).toBe('transaction.noEndDate');
    await act(async () => second?.onClear?.());
    expect(result.current.endDate).toBeNull();
  });
});
