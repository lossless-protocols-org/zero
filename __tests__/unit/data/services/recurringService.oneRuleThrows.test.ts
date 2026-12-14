/**
 * Launch item A-10 (2): one recurring rule that throws while its entry is being made must not stop
 * the other rules. Before, every due rule was prepared in one write and one throw undid them all,
 * on every open, with one line in the error log (src/pro/reconcile.ts) and nothing on screen.
 */
import {database} from '../../../../src/data/database/database';
import {createRule, getRuleById, materialiseDue, type RuleFields} from '../../../../src/data/services/recurringService';
import {clearErrorLog, getErrorLog} from '../../../../src/platform/errorLog';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';
import type {IsoDay} from '../../../../src/domain/types';
import type {RecurringRule} from '../../../../src/data/database/models/RecurringRule';
import type {Expense} from '../../../../src/data/database/models/Expense';

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  clearErrorLog();
});

const rule = (title: string, amount: number): RuleFields => ({
  target: 'expense',
  title,
  categoryId: seed.snacks,
  accountId: seed.bank,
  toAccountId: null,
  amount,
  cadence: 'monthly',
  interval: 1,
  startDate: '2026-11-01',
  endDate: null,
  remindDaysBefore: null,
});
const TODAY = '2026-11-01' as IsoDay; // a calendar day, written as YYYY-MM-DD
const expenses = async () =>
  ((await database.get('expenses').query().unsafeFetchRaw()) as Array<{title: string; amount: number}>) // raw rows of the expenses table
    .map(row => [row.title, row.amount]);

/** Damages a stored rule the way a bad row would be: its first day is no day at all. */
const damage = async (ruleId: string): Promise<void> => {
  await database.write(async () => {
    const row = await database.get<RecurringRule>('recurring_rules').find(ruleId);
    await row.update(r => {
      r.startDate = 'not-a-day';
    });
  });
};

/**
 * Makes the write of one rule's entry throw, as a fault in the engine or the database layer would:
 * no stored value was found that makes a rule throw (bad cadence, target and day all fall back).
 */
const failEntriesTitled = (title: string): jest.SpyInstance => {
  const collection = database.get<Expense>('expenses');
  const prepareCreate = collection.prepareCreate.bind(collection);
  return jest.spyOn(collection, 'prepareCreate').mockImplementation(builder => {
    const probe = {title: ''};
    builder?.(probe as Expense); // only the fields the rule sets are read back
    if (probe.title === title) {
      throw new Error('disk I/O error');
    }
    return prepareCreate(builder);
  });
};

describe('materialiseDue when one rule throws', () => {
  it('still makes the entries of the rules before and after it, and logs the failure once', async () => {
    const rent = await createRule(seed.userId, rule('Rent', 18000), TODAY);
    const broken = await createRule(seed.userId, rule('Broken', 500), TODAY);
    const gym = await createRule(seed.userId, rule('Gym', 1200), TODAY);
    const spy = failEntriesTitled('Broken');

    const result = await materialiseDue(seed.userId, TODAY).finally(() => spy.mockRestore());

    expect(result.written).toBe(2);
    expect((await expenses()).sort()).toEqual([
      ['Gym', 1200],
      ['Rent', 18000],
    ]);
    // The good rules moved on; the failed one is where it was, to be tried again.
    expect(await getRuleById(rent)).toMatchObject({nextRun: '2026-12-01'});
    expect(await getRuleById(gym)).toMatchObject({nextRun: '2026-12-01'});
    expect(await getRuleById(broken)).toMatchObject({nextRun: '2026-11-01'});
    const logged = getErrorLog().filter(entry => entry.message.includes('recurring'));
    expect(logged).toHaveLength(1);
    expect(logged[0]?.fatal).toBe(false);
    expect(logged[0]?.message).toContain('1 of 3');
    expect(logged[0]?.message).toContain('disk I/O error');
    // The log never carries what the user typed.
    expect(logged[0]?.message).not.toContain('Broken');
  });

  it('the failed rule is made on the next run, once, when the fault has gone', async () => {
    await createRule(seed.userId, rule('Rent', 18000), TODAY);
    await createRule(seed.userId, rule('Broken', 500), TODAY);
    const spy = failEntriesTitled('Broken');
    await materialiseDue(seed.userId, TODAY).finally(() => spy.mockRestore());
    expect((await materialiseDue(seed.userId, TODAY)).written).toBe(1);
    expect((await materialiseDue(seed.userId, TODAY)).written).toBe(0);
    expect((await expenses()).sort()).toEqual([
      ['Broken', 500],
      ['Rent', 18000],
    ]);
  });

  it('a rule whose stored first day is unreadable throws nothing and stops nothing', async () => {
    await createRule(seed.userId, rule('Rent', 18000), TODAY);
    await damage(await createRule(seed.userId, rule('Damaged', 500), TODAY));
    expect((await materialiseDue(seed.userId, TODAY)).written).toBe(1);
    expect(await expenses()).toEqual([['Rent', 18000]]);
    expect(getErrorLog()).toHaveLength(0);
  });
});
