/**
 * Recurring rules (plan P9): a run makes at most one occurrence per rule and
 * any number of runs make it once; a rule more than one behind is asked
 * about, not filled; a rule whose amount varies waits to be confirmed; a rule
 * whose category or account went away waits, paused, and is never repaired;
 * deleting a rule keeps what it made. Real LokiJS database.
 */
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../src/data/database/database';
import {
  RecurringRuleError,
  catchUp,
  confirmOccurrence,
  createRule,
  deleteRule,
  getRuleById,
  getRules,
  getDueThrough,
  getUpcoming,
  materialiseDue,
  payOccurrence,
  prepareReopenPaid,
  undoPaid,
  setRulePaused,
  skipOccurrence,
  startFromToday,
  updateRule,
  type RuleFields,
} from '../../../../src/data/services/recurringService';
import {setAccountArchived} from '../../../../src/data/services/accountService';
import {getAccountBalance} from '../../../../src/data/services/netWorthService';
import {defaultIncomeCategoryId} from '../../../../src/data/database/defaultIncomeCategory';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';
import * as services from '../../../harness/services';
import type {IsoDay} from '../../../../src/domain/types';
import type {Expense} from '../../../../src/data/database/models/Expense';

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
});

const rent = (more: Partial<RuleFields> = {}): RuleFields => ({
  target: 'expense',
  title: 'Rent',
  categoryId: seed.snacks,
  accountId: seed.bank,
  toAccountId: null,
  amount: 18000,
  cadence: 'monthly',
  interval: 1,
  startDate: '2026-11-01',
  endDate: null,
  remindDaysBefore: null,
  ...more,
});
const raw = async (table: string) =>
  (await database.get(table).query().unsafeFetchRaw()) as Array<Record<string, unknown>>;
const ruleError = (write: Promise<unknown>) =>
  write.then(
    () => 'accepted',
    (error: unknown) => (error instanceof RecurringRuleError ? error.rule : String(error)),
  );
const d = (day: string) => day as IsoDay; // the tests' days are written as YYYY-MM-DD
/** The device clock at noon on a day: a pause is stamped with it (setRulePaused reads when it was paused). */
const pauseClockAt = (year: number, month: number, day: number) =>
  jest.useFakeTimers({now: new Date(year, month - 1, day, 12).getTime(), advanceTimers: true});
afterEach(() => jest.useRealTimers());

describe('the write path', () => {
  it('starts at the first occurrence on or after today: no entries for days before it was set up', async () => {
    const id = await createRule(seed.userId, rent({startDate: '2026-08-01'}), d('2026-11-11'));
    expect(await getRuleById(id)).toMatchObject({nextRun: '2026-12-01', nextIndex: 4, status: 'active'});
  });

  it('refuses what cannot run', async () => {
    const today = d('2026-11-11');
    expect(await ruleError(createRule(seed.userId, rent({title: ' '}), today))).toBe('titleNotValid');
    expect(await ruleError(createRule(seed.userId, rent({amount: 0}), today))).toBe('amountNotValid');
    expect(await ruleError(createRule(seed.userId, rent({interval: 0}), today))).toBe('notAnInterval');
    expect(await ruleError(createRule(seed.userId, rent({startDate: '2026-02-30'}), today))).toBe('notADay');
    expect(await ruleError(createRule(seed.userId, rent({endDate: '2026-10-01'}), today))).toBe('endBeforeStart');
    expect(await ruleError(createRule(seed.userId, rent({remindDaysBefore: 31}), today))).toBe('notAReminder');
    expect(
      await ruleError(createRule(seed.userId, rent({categoryId: defaultIncomeCategoryId(seed.userId)}), today)),
    ).toBe('notACategory');
    expect(
      await ruleError(
        createRule(seed.userId, rent({target: 'transfer', categoryId: '', toAccountId: seed.bank}), today),
      ),
    ).toBe('sameAccount');
    expect(await getRules(seed.userId)).toEqual([]);
  });

  it('an edit changes only what it names; a new schedule starts again from today', async () => {
    const id = await createRule(seed.userId, rent(), d('2026-11-01'));
    await updateRule(id, {amount: 19000}, d('2026-11-20'));
    expect(await getRuleById(id)).toMatchObject({amount: 19000, nextRun: '2026-11-01', title: 'Rent'});
    await updateRule(id, {startDate: '2026-11-05'}, d('2026-11-20'));
    expect(await getRuleById(id)).toMatchObject({nextRun: '2026-12-05'});
  });
});

describe('materialiseDue', () => {
  it('makes the one due occurrence on its rule’s account, and any number of runs make it once', async () => {
    const id = await createRule(seed.userId, rent(), d('2026-11-01'));
    expect(await materialiseDue(seed.userId, d('2026-11-01'))).toEqual({written: 1, behind: [], asks: []});
    expect(await materialiseDue(seed.userId, d('2026-11-01'))).toEqual({written: 0, behind: [], asks: []});
    const made = (await raw('expenses')).filter(e => e['recurring_id'] === id);
    expect(made).toEqual([
      expect.objectContaining({title: 'Rent', amount: 18000, date: '2026-11-01T09:00:00', account_id: seed.bank}),
    ]);
    expect(await getRuleById(id)).toMatchObject({nextRun: '2026-12-01'});
  });

  // Audit 2026-12-24 (B113): what was made is the rule's own count, not the rows found on a day.
  // The row and the rule's move are one batch, so no crash leaves one without the other; a row of
  // the rule on the due day is one the user moved there (recurringService.movedEntry.test.ts).
  it('a row of the rule already on the day does not stand in for the occurrence the rule still waits on', async () => {
    const id = await createRule(seed.userId, rent(), d('2026-11-01'));
    await database.write(async () => {
      await database.get('expenses').create(e => {
        Object.assign(e._raw, {
          user_id: seed.userId,
          title: 'Rent',
          amount: 18000,
          description: '',
          category_id: seed.snacks,
          date: '2026-11-01T09:00:00',
          account_id: seed.bank,
          recurring_id: id,
        });
      });
    });
    expect((await materialiseDue(seed.userId, d('2026-11-01'))).written).toBe(1);
    expect((await raw('expenses')).filter(e => e['recurring_id'] === id)).toHaveLength(2);
    expect(await getRuleById(id)).toMatchObject({nextRun: '2026-12-01'});
    // Any number of runs still make it once.
    expect((await materialiseDue(seed.userId, d('2026-11-01'))).written).toBe(0);
    expect((await raw('expenses')).filter(e => e['recurring_id'] === id)).toHaveLength(2);
  });

  it('a rule more than one behind is asked about, not filled', async () => {
    const id = await createRule(seed.userId, rent(), d('2026-11-01'));
    expect(await materialiseDue(seed.userId, d('2027-02-15'))).toEqual({
      written: 0,
      behind: [{ruleId: id, title: 'Rent', missed: 4}],
      asks: [],
    });
    expect(await raw('expenses')).toEqual([]);
  });

  it('"add the missed entries" makes each, once; "start from today" skips them', async () => {
    const id = await createRule(seed.userId, rent(), d('2026-11-01'));
    expect(await catchUp(id, d('2027-02-15'))).toBe(4);
    expect(await catchUp(id, d('2027-02-15'))).toBe(0);
    expect((await raw('expenses')).map(e => String(e['date']).slice(0, 10)).sort()).toEqual([
      '2026-11-01',
      '2026-12-01',
      '2027-01-01',
      '2027-02-01',
    ]);
    const other = await createRule(seed.userId, rent({title: 'Gym', startDate: '2026-11-03'}), d('2026-11-01'));
    await startFromToday(other, d('2027-02-03'));
    expect(await getRuleById(other)).toMatchObject({nextRun: '2027-02-03'});
    expect((await materialiseDue(seed.userId, d('2027-02-03'))).written).toBe(1);
  });

  it('a rule whose amount varies waits to be confirmed, or skipped', async () => {
    const id = await createRule(seed.userId, rent({title: 'Electricity', amount: null}), d('2026-11-01'));
    const {asks} = await materialiseDue(seed.userId, d('2026-11-01'));
    expect(asks).toEqual([{ruleId: id, index: 0, day: '2026-11-01', target: 'expense', title: 'Electricity'}]);
    expect(await raw('expenses')).toEqual([]);
    await confirmOccurrence(id, 0, 1234.5);
    // A stale screen: the occurrence was already confirmed. Refused, so it cannot report an entry made.
    expect(await ruleError(confirmOccurrence(id, 0, 99))).toBe('notWaiting');
    expect(await ruleError(skipOccurrence(id, 5))).toBe('notWaiting');
    expect((await raw('expenses')).map(e => e['amount'])).toEqual([1234.5]);
    await skipOccurrence(id, 1);
    expect(await getRuleById(id)).toMatchObject({nextIndex: 2, nextRun: '2027-01-01'});
    await expect(confirmOccurrence(id, 2, 0)).rejects.toBeInstanceOf(RecurringRuleError);
  });

  it('money in and transfers are made too, by day, with the rule’s note', async () => {
    const salary = await createRule(
      seed.userId,
      rent({target: 'income', title: 'Salary', categoryId: defaultIncomeCategoryId(seed.userId), amount: 50000}),
      d('2026-11-01'),
    );
    const sip = await createRule(
      seed.userId,
      rent({target: 'transfer', title: 'SIP', categoryId: '', toAccountId: seed.fund, amount: 5000}),
      d('2026-11-01'),
    );
    expect((await materialiseDue(seed.userId, d('2026-11-01'))).written).toBe(2);
    expect(await raw('incomes')).toEqual([
      expect.objectContaining({note: 'Salary', amount: 50000, date: '2026-11-01', recurring_id: salary}),
    ]);
    expect(await raw('transfers')).toEqual([
      expect.objectContaining({note: 'SIP', from_account_id: seed.bank, to_account_id: seed.fund, recurring_id: sip}),
    ]);
  });

  it('a paused rule, or one whose account was archived, makes nothing and says why', async () => {
    const paused = await createRule(seed.userId, rent(), d('2026-11-01'));
    pauseClockAt(2026, 11, 1);
    await setRulePaused(paused, true);
    const waiting = await createRule(seed.userId, rent({title: 'Card', accountId: seed.card}), d('2026-11-01'));
    await setAccountArchived(seed.card, true);
    expect((await materialiseDue(seed.userId, d('2026-11-01'))).written).toBe(0);
    expect((await getRuleById(paused))?.status).toBe('paused');
    expect((await getRuleById(waiting))?.status).toBe('needsAccount');
    // Resumed later, it starts from that day: the paused days were not missed (RULE-026).
    await setRulePaused(paused, false, d('2026-12-02'));
    expect((await materialiseDue(seed.userId, d('2026-12-02'))).behind).toEqual([]);
    expect(await getRuleById(paused)).toMatchObject({status: 'active', nextRun: '2027-01-01'});
  });

  it('a rule whose category was archived waits for a category, and saving it unchanged leaves it waiting', async () => {
    const id = await createRule(seed.userId, rent(), d('2026-11-01'));
    await services.softDeleteCategoryById(seed.snacks);
    expect((await getRuleById(id))?.status).toBe('needsCategory');
    await updateRule(id, {amount: 100}, d('2026-11-01'));
    expect((await materialiseDue(seed.userId, d('2026-11-01'))).written).toBe(0);
  });

  it('stops after its end date', async () => {
    const id = await createRule(seed.userId, rent({endDate: '2026-11-30'}), d('2026-11-01'));
    await materialiseDue(seed.userId, d('2026-11-01'));
    expect(await getRuleById(id)).toMatchObject({nextRun: null, status: 'ended'});
    expect((await materialiseDue(seed.userId, d('2027-01-01'))).written).toBe(0);
  });
});

describe('a rule that varies, behind', () => {
  it('is never offered as "add the missed entries": its oldest due occurrence waits to be confirmed', async () => {
    const id = await createRule(seed.userId, rent({title: 'Electricity', amount: null}), d('2026-11-01'));
    const {behind, asks} = await materialiseDue(seed.userId, d('2027-01-15'));
    expect(behind).toEqual([]);
    expect(asks).toEqual([{ruleId: id, index: 0, day: '2026-11-01', target: 'expense', title: 'Electricity'}]);
    await confirmOccurrence(id, 0, 10);
    expect((await materialiseDue(seed.userId, d('2027-01-15'))).asks.map(a => a.day)).toEqual(['2026-12-01']);
  });
});

describe('deleteRule and getUpcoming', () => {
  it('deleting a rule keeps what it made, as ordinary entries', async () => {
    const id = await createRule(seed.userId, rent(), d('2026-11-01'));
    await materialiseDue(seed.userId, d('2026-11-01'));
    await deleteRule(id);
    expect(await getRules(seed.userId)).toEqual([]);
    expect(await database.get('expenses').query(Q.where('title', 'Rent')).fetchCount()).toBe(1);
    expect((await raw('expenses')).map(e => e['recurring_id'])).toEqual([null]);
  });

  it('lists what is coming, soonest first; a paused rule has nothing coming', async () => {
    await createRule(seed.userId, rent({remindDaysBefore: 1}), d('2026-11-01'));
    const gym = await createRule(
      seed.userId,
      rent({title: 'Gym', amount: null, cadence: 'weekly', startDate: '2026-11-03'}),
      d('2026-11-01'),
    );
    expect((await getUpcoming(seed.userId, d('2026-11-01'), 10)).map(u => [u.title, u.day])).toEqual([
      ['Rent', '2026-11-01'],
      ['Gym', '2026-11-03'],
      ['Gym', '2026-11-10'],
    ]);
    await setRulePaused(gym, true);
    expect((await getUpcoming(seed.userId, d('2026-11-02'), 40)).map(u => u.day)).toEqual(['2026-12-01']);
  });

  // Audit 2026-12-24 (B115, NOTIF-103): an untitled move is worded by where it goes, so the name is told.
  it('names the account a move goes to, and none for an entry', async () => {
    await createRule(seed.userId, rent({remindDaysBefore: 1}), d('2026-11-01'));
    await createRule(
      seed.userId,
      rent({target: 'transfer', title: '', categoryId: '', toAccountId: seed.card, startDate: '2026-11-02'}),
      d('2026-11-01'),
    );
    expect((await getUpcoming(seed.userId, d('2026-11-01'), 1)).map(u => [u.target, u.toAccountName])).toEqual([
      ['expense', ''],
      ['transfer', 'Amex'],
    ]);
  });
});

// UX revamp v2: what a month still holds, and which of it takes money out of what can be spent.
describe('getDueThrough', () => {
  it('lists what is still to come through a day, both ends included, and nothing for an empty stretch', async () => {
    await createRule(seed.userId, rent({startDate: '2026-11-20'}), d('2026-11-13'));
    await createRule(seed.userId, rent({title: 'Next month', startDate: '2026-12-01'}), d('2026-11-13'));
    const due = await getDueThrough(seed.userId, d('2026-11-13'), d('2026-11-30'));
    expect(due.map(u => [u.title, u.day])).toEqual([['Rent', '2026-11-20']]);
    expect((await getDueThrough(seed.userId, d('2026-11-20'), d('2026-11-20'))).map(u => u.title)).toEqual(['Rent']);
    expect(await getDueThrough(seed.userId, d('2026-11-21'), d('2026-11-20'))).toEqual([]);
  });

  it('what leaves money in hand: an expense from it, a card bill, money put away; never money in or a charge to the card', async () => {
    const transfer = (title: string, toAccountId: string) =>
      rent({target: 'transfer', title, categoryId: '', toAccountId, startDate: '2026-11-20'});
    await createRule(seed.userId, rent({startDate: '2026-11-20'}), d('2026-11-13'));
    await createRule(seed.userId, transfer('Card bill', seed.card), d('2026-11-13'));
    await createRule(seed.userId, transfer('SIP', seed.fund), d('2026-11-13'));
    await createRule(
      seed.userId,
      rent({title: 'Prime', accountId: seed.card, startDate: '2026-11-20'}),
      d('2026-11-13'),
    );
    await createRule(
      seed.userId,
      rent({
        target: 'income',
        title: 'Salary',
        categoryId: defaultIncomeCategoryId(seed.userId),
        startDate: '2026-11-20',
      }),
      d('2026-11-13'),
    );
    const due = await getDueThrough(seed.userId, d('2026-11-13'), d('2026-11-30'));
    expect(Object.fromEntries(due.map(u => [u.title, u.leaves]))).toEqual({
      Rent: true,
      // The card's debt is no longer taken off money in hand, so paying its bill leaves it (approved model A2).
      'Card bill': true,
      SIP: true,
      // Charged to the card: money in hand changes only when the bill is paid.
      Prime: false,
      Salary: false,
    });
    // Only the bill pays down what is owed: the Debts tab's "next due".
    expect(due.filter(u => u.paysDebt).map(u => u.title)).toEqual(['Card bill']);
    // A transfer into a card is a card bill: Coming up says how much of Still to pay it is (D-L).
    expect(due.filter(u => u.paysCard).map(u => u.title)).toEqual(['Card bill']);
  });
});

/** Audit findings of 2026-11-29 (M2, M13 and the Paid/Skip low): the user's scenario, figures worked by hand. */
describe('audit 2026-11-29', () => {
  it('M2: every 8 years starts 8 years on, and nothing is made before then', async () => {
    const id = await createRule(
      seed.userId,
      rent({cadence: 'yearly', interval: 8, startDate: '2026-01-15'}),
      d('2026-11-29'),
    );
    expect(await getRuleById(id)).toMatchObject({nextIndex: 1, nextRun: '2034-01-15'});
    expect(await materialiseDue(seed.userId, d('2027-06-01'))).toEqual({written: 0, behind: [], asks: []});
  });

  it('M13: "40 missed" adds 40, not 13 and not more', async () => {
    const id = await createRule(seed.userId, rent({cadence: 'everyNDays', startDate: '2026-11-01'}), d('2026-11-01'));
    // 1 Nov to 10 Dec, both included: 30 + 10 days.
    expect((await materialiseDue(seed.userId, d('2026-12-10'))).behind).toEqual([
      {ruleId: id, title: 'Rent', missed: 40},
    ]);
    expect(await catchUp(id, d('2026-12-10'))).toBe(40);
    expect(await raw('expenses')).toHaveLength(40);
  });

  it('M13: past the most one "Add them" makes, the count says that most, and the rest is asked about again', async () => {
    const id = await createRule(seed.userId, rent({cadence: 'everyNDays', startDate: '2026-01-01'}), d('2026-01-01'));
    // 1 Jan 2026 to 1 Mar 2027, both included: 365 + 31 + 28 + 1 = 425 days.
    expect((await materialiseDue(seed.userId, d('2027-03-01'))).behind).toEqual([
      {ruleId: id, title: 'Rent', missed: 400},
    ]);
    expect(await catchUp(id, d('2027-03-01'))).toBe(400);
    expect((await materialiseDue(seed.userId, d('2027-03-01'))).behind).toEqual([
      {ruleId: id, title: 'Rent', missed: 25},
    ]);
    expect(await catchUp(id, d('2027-03-01'))).toBe(25);
    expect(await raw('expenses')).toHaveLength(425);
  });

  it('Skip, then a new schedule: the skipped day is not made after all', async () => {
    const id = await createRule(seed.userId, rent(), d('2026-11-01'));
    await skipOccurrence(id, 0);
    await updateRule(id, {interval: 2}, d('2026-11-01'));
    // Every 2 months from 1 Nov: 1 Nov was handled, so 1 Jan.
    expect(await getRuleById(id)).toMatchObject({nextRun: '2027-01-01'});
    expect((await materialiseDue(seed.userId, d('2026-11-01'))).written).toBe(0);
    expect(await raw('expenses')).toEqual([]);
  });

  it('Paid early, then a new schedule: the paid occurrence is not made a second time', async () => {
    const id = await createRule(seed.userId, rent({startDate: '2026-11-20'}), d('2026-11-10'));
    await payOccurrence(id, 0, d('2026-11-10'), '10:00:00');
    await updateRule(id, {interval: 2}, d('2026-11-10'));
    // 20 Nov was paid on the 10th: every 2 months from 20 Nov, the next is 20 Jan.
    expect(await getRuleById(id)).toMatchObject({nextRun: '2027-01-20'});
    expect((await materialiseDue(seed.userId, d('2026-11-20'))).written).toBe(0);
    expect(await raw('expenses')).toHaveLength(1);
  });
});

/**
 * Owner ruling D-O (swipe) and D-N (design audit 2026-12): a Paid swipe on a
 * coming-up row has a named undo. Paid is a write, so undo reverses it: the
 * entry goes and the rule waits on that occurrence again, in one write.
 */
describe('undoing a Paid', () => {
  it('takes the entry back and the rule waits on the same day again', async () => {
    const id = await createRule(seed.userId, rent({startDate: '2026-11-20'}), d('2026-11-10'));
    const paid = await payOccurrence(id, 0, d('2026-11-10'), '10:00:00');
    expect(await raw('expenses')).toHaveLength(1);
    await undoPaid(paid);
    expect(await raw('expenses')).toEqual([]);
    expect(await getRuleById(id)).toMatchObject({nextIndex: 0, nextRun: '2026-11-20'});
  });

  it('puts the account back as it was before Paid (H13: the undo is whole)', async () => {
    const bankOn = async () => (await getAccountBalance(seed.userId, seed.bank, '2026-11-30')).balance;
    const before = await bankOn();
    const id = await createRule(seed.userId, rent({startDate: '2026-11-20'}), d('2026-11-10'));
    const paid = await payOccurrence(id, 0, d('2026-11-10'), '10:00:00');
    expect(await bankOn()).toBe(before - 18000);
    await undoPaid(paid);
    expect(await bankOn()).toBe(before);
  });

  it('refuses once the rule has moved on since, and changes nothing', async () => {
    const id = await createRule(seed.userId, rent({startDate: '2026-11-20'}), d('2026-11-10'));
    const paid = await payOccurrence(id, 0, d('2026-11-10'), '10:00:00');
    await skipOccurrence(id, 1);
    await expect(undoPaid(paid)).rejects.toThrow(RecurringRuleError);
    expect(await raw('expenses')).toHaveLength(1);
  });
});

/**
 * Owner ruling A11 (F138): deleting the entry a Paid made puts the occurrence back, as a
 * delete service does it: the row and the rule's rewind in one batch.
 */
describe('resuming a paused rule', () => {
  it("resumes from today with nothing counted as missed, and makes today's if it falls today", async () => {
    const tea = await createRule(
      seed.userId,
      rent({title: 'Tea', amount: 10, cadence: 'everyNDays', startDate: '2026-11-01'}),
      d('2026-11-01'),
    );
    await materialiseDue(seed.userId, d('2026-11-01'));
    pauseClockAt(2026, 11, 1);
    await setRulePaused(tea, true);
    expect((await materialiseDue(seed.userId, d('2026-11-05'))).written).toBe(0);
    await setRulePaused(tea, false, d('2026-11-05'));
    const run = await materialiseDue(seed.userId, d('2026-11-05'));
    expect(run.behind).toEqual([]);
    expect(run.written).toBe(1);
    expect((await raw('expenses')).map(row => String(row['date']).slice(0, 10))).toEqual(['2026-11-01', '2026-11-05']);
  });

  // Review fix P4-CRV4: what was already overdue when the rule was paused was missed, not paused, so
  // a resume still asks about it. One cursor cannot skip the paused days after it: they are asked
  // about with it (the user picks "add them" or "start from today").
  it('still asks about what was already overdue when it was paused', async () => {
    pauseClockAt(2026, 10, 1);
    const rule = await createRule(seed.userId, rent({startDate: '2026-10-01'}), d('2026-10-01'));
    pauseClockAt(2026, 11, 10);
    await setRulePaused(rule, true);
    await setRulePaused(rule, false, d('2026-12-05'));
    expect((await materialiseDue(seed.userId, d('2026-12-05'))).behind).toEqual([
      {ruleId: rule, title: 'Rent', missed: 3},
    ]);
  });

  it('asks rather than drops when the stamp it reads the pause day from moved later (an edit while paused)', async () => {
    pauseClockAt(2026, 11, 10);
    const rule = await createRule(seed.userId, rent({startDate: '2026-11-20'}), d('2026-11-10'));
    await setRulePaused(rule, true);
    pauseClockAt(2026, 12, 1);
    await updateRule(rule, {title: 'Flat rent'}, d('2026-12-01'));
    await setRulePaused(rule, false, d('2026-12-05'));
    expect((await getRuleById(rule))?.nextRun).toBe('2026-11-20');
  });
});

describe('deleting the entry a Paid made', () => {
  const deleteExpense = async (id: string, today: IsoDay) =>
    database.write(async () => {
      const row = await database.get<Expense>('expenses').find(id);
      await database.batch([row.prepareDestroyPermanently(), ...(await prepareReopenPaid(row, today))]);
    });

  it('puts the rule back on that occurrence', async () => {
    const id = await createRule(seed.userId, rent({startDate: '2026-11-20'}), d('2026-11-10'));
    const paid = await payOccurrence(id, 0, d('2026-11-10'), '10:00:00');
    await deleteExpense(paid.entryId, d('2026-11-12'));
    expect(await raw('expenses')).toEqual([]);
    expect(await getRuleById(id)).toMatchObject({nextIndex: 0, nextRun: '2026-11-20'});
  });

  it('leaves an entry made on its day deleted: the producers do not make it again', async () => {
    const id = await createRule(seed.userId, rent(), d('2026-11-01'));
    await materialiseDue(seed.userId, d('2026-11-01'));
    const [made] = await raw('expenses');
    await deleteExpense(String(made?.['id']), d('2026-11-02'));
    expect(await getRuleById(id)).toMatchObject({nextRun: '2026-12-01'});
    expect((await materialiseDue(seed.userId, d('2026-11-02'))).written).toBe(0);
    expect(await raw('expenses')).toEqual([]);
  });

  it('leaves the rule where it is once it has moved on since (a Skip after the Paid)', async () => {
    const id = await createRule(seed.userId, rent({startDate: '2026-11-20'}), d('2026-11-10'));
    const paid = await payOccurrence(id, 0, d('2026-11-10'), '10:00:00');
    jest.useFakeTimers({now: Date.now() + 5000, advanceTimers: true});
    try {
      await skipOccurrence(id, 1);
    } finally {
      jest.useRealTimers();
    }
    await deleteExpense(paid.entryId, d('2026-11-12'));
    expect(await getRuleById(id)).toMatchObject({nextIndex: 2});
  });
});
