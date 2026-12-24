/**
 * QA 2026-11-22 (zero 3.0, logic layer): recurring rules end to end through
 * the real hooks and services on the LokiJS database. Bug cases are
 * `it.failing('REC-n …')`: green while the bug exists, red once it is fixed.
 * Bug sheet: references/qa/bugs/entries-recurring.md.
 *
 * The owner's report (REC-1): "I updated one recurring entry from Cash to SBI
 * but it is not updating." Every reading of that phrase is reproduced below.
 */
import {act, waitFor} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {Q} from '@nozbe/watermelondb';
import {database} from '../../src/data/database/database';
import type {Expense} from '../../src/data/database/models/Expense';
import type {Income} from '../../src/data/database/models/Income';
import type {Transfer} from '../../src/data/database/models/Transfer';
import {createAccount} from '../../src/data/services/accountService';
import {getExpenseAccountId, getExpenseById} from '../../src/data/services/expenseService';
import {
  catchUp,
  confirmOccurrence,
  deleteRule,
  getDueThrough,
  getRuleById,
  getRules,
  getUpcoming,
  materialiseDue,
  setRulePaused,
  skipOccurrence,
  startFromToday,
  updateRule,
} from '../../src/data/services/recurringService';
import {useRuleForm} from '../../src/features/recurring/hooks/useRuleForm';
import {useExpenseForm} from '../../src/features/spending/hooks/useExpenseForm';
import {useComingUp, useComingUpActions} from '../../src/ui/hooks/useComingUp';
import {saveRepeating} from '../../src/ui/hooks/useRepeat';
import type {IsoDay} from '../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import {seedRule} from '../harness/recurringSeed';
import {resetEntitlement, setEntitlement} from '../harness/mocks/entitlement';
import {renderHookInApp} from '../harness/render';
import * as reminders from '../../src/pro/reminders';
import * as services from '../harness/services';
import {store} from '../../src/store/store';
import {fetchCategories} from '../../src/store/slices/categoryDataSlice';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../harness/mocks/focusEffect'),
}));
jest.mock('../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../src/pro/entitlementStore', () => require('../harness/mocks/entitlement').entitlementStoreMock());

/** "Today" for every case: 22 Nov 2026, 10:00 local. */
const TODAY = '2026-11-22' as IsoDay;
const NOW = new Date(2026, 10, 22, 10, 0, 0);

let seed: AccountsSeed;
let sbi = '';

beforeEach(async () => {
  jest.useFakeTimers({now: NOW, advanceTimers: true});
  // Native notifications cannot run under jest: the permission is already granted.
  jest.spyOn(reminders, 'reminderPermission').mockResolvedValue('granted');
  seed = await seedAccounts();
  sbi = await createAccount(seed.userId, {
    name: 'SBI',
    type: 'bank',
    openingBalance: 1000,
    openingDate: null,
    icon: 'landmark',
    color: '#123456',
  });
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/** The account picker answers `id`, as a tap on that row does. */
const pickerAnswers = (id: string) =>
  jest.spyOn(SheetManager, 'show').mockImplementation(async (_sheet, options) => {
    (options as {payload: {onSelect: (picked: string) => void}}).payload.onSelect(id); // the picker's own payload
    return undefined;
  });

const expensesOf = (ruleId: string) => database.get<Expense>('expenses').query(Q.where('recurring_id', ruleId)).fetch();

describe('REC-1: "I updated one recurring entry from Cash to SBI but it is not updating"', () => {
  it('reading 1 (rule form): changing the rule account Cash → SBI saves it on the rule', async () => {
    const ruleId = await seedRule(seed, {accountId: seed.cash, startDate: '2026-12-01'}, TODAY);
    pickerAnswers(sbi);
    const {result} = await renderHookInApp(() => useRuleForm(ruleId));
    await waitFor(() => expect(result.current.loaded).not.toBeNull());
    expect(result.current.from?.id).toBe(seed.cash);
    await act(async () => result.current.pickAccount('from'));
    expect(result.current.from?.id).toBe(sbi);
    expect(result.current.isValid).toBe(true);
    await act(async () => result.current.save());
    expect((await getRuleById(ruleId))?.accountId).toBe(sbi);
  });

  it('reading 1: the next occurrence materialised after the edit is on SBI', async () => {
    const ruleId = await seedRule(seed, {accountId: seed.cash, startDate: '2026-12-01'}, TODAY);
    await updateRule(ruleId, {accountId: sbi}, TODAY);
    await materialiseDue(seed.userId, '2026-12-01' as IsoDay);
    const made = await expensesOf(ruleId);
    expect(made.map(e => [e.date, e.accountId])).toEqual([['2026-12-01T09:00:00', sbi]]);
  });

  it('reading 1: Coming up (getUpcoming + useComingUp) names SBI after the edit', async () => {
    const ruleId = await seedRule(seed, {accountId: seed.cash, startDate: '2026-11-25'}, TODAY);
    const {result} = await renderHookInApp(() => useComingUp([], true));
    await waitFor(() => expect(result.current.rules).toHaveLength(1));
    await act(async () => updateRule(ruleId, {accountId: sbi}, TODAY));
    const due = await getUpcoming(seed.userId, TODAY, 7);
    const view = await renderHookInApp(() => useComingUp(due, true));
    await waitFor(() => expect(view.result.current.rows[0]?.account).toBe('SBI'));
    // The already-mounted hook (Home behind the form) re-reads on the rule write as well.
    await waitFor(() => expect(result.current.rules[0]?.accountId).toBe(sbi));
  });

  it('reading 1: Paid on a Coming up row after the edit records the entry on SBI', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    const ruleId = await seedRule(seed, {accountId: seed.cash, startDate: '2026-11-25'}, TODAY);
    await updateRule(ruleId, {accountId: sbi}, TODAY);
    const [due] = await getUpcoming(seed.userId, TODAY, 7);
    if (!due) {
      throw new Error('no occurrence coming');
    }
    const {result} = await renderHookInApp(() => useComingUpActions());
    await act(async () =>
      result.current.paid({
        due,
        title: due.title,
        category: undefined,
        account: 'SBI',
        toAccount: '',
        when: '',
        actionable: true,
        paysBill: false,
      }),
    );
    const made = await database.get<Expense>('expenses').query(Q.where('title', 'Rent')).fetch();
    expect(made.map(e => e.accountId)).toEqual([sbi]);
  });

  it('reading 2 (entry form, "Just this one"): a rule-made expense moves to SBI', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    const ruleId = await seedRule(seed, {accountId: seed.cash, startDate: '2026-11-01', amount: 500}, '2026-11-01');
    await materialiseDue(seed.userId, TODAY);
    const [made] = await expensesOf(ruleId);
    const editing = await getExpenseById(made?.id ?? '');
    if (!editing) {
      throw new Error('the rule made nothing');
    }
    pickerAnswers(sbi);
    const {result} = await renderHookInApp(() => useExpenseForm(editing));
    await waitFor(() => expect(result.current.account.selected?.id).toBe(seed.cash));
    await waitFor(() => expect(result.current.selectedCategories).toHaveLength(1));
    await act(async () => result.current.account.pick());
    await act(async () => result.current.save());
    expect(await getExpenseAccountId(editing.id)).toBe(sbi);
    // By design "Just this one" leaves the rule alone (useOpenEntry): the next one is still on Cash.
    expect((await getRuleById(ruleId))?.accountId).toBe(seed.cash);
  });

  it('REC-1 editing the rule ("The recurring entry") from a rule-made entry moves that entry to SBI too', async () => {
    // Added today with Repeat monthly on Cash (the add form's path): today's entry IS the rule's first occurrence.
    await saveRepeating(
      seed.userId,
      {target: 'expense', title: 'Gym', categoryId: seed.snacks, accountId: seed.cash, amount: 1200},
      {cadence: 'monthly', day: TODAY, endDate: null},
    );
    const [rule] = await getRules(seed.userId);
    const [entry] = rule ? await expensesOf(rule.id) : [];
    if (!rule || !entry) {
      throw new Error('no rule or no entry');
    }
    // Tap the entry → "The recurring entry" → rule form opened with that entry (useOpenEntry) → SBI → Update.
    pickerAnswers(sbi);
    const {result} = await renderHookInApp(() => useRuleForm(rule.id, entry.id));
    await waitFor(() => expect(result.current.loaded).not.toBeNull());
    await act(async () => result.current.pickAccount('from'));
    await act(async () => result.current.save());
    expect((await getRuleById(rule.id))?.accountId).toBe(sbi);
    expect(await getExpenseAccountId(entry.id)).toBe(sbi);
  });

  it('REC-1 owner decision: the tapped entry and later ones follow the rule edit, earlier ones keep their values', async () => {
    const ruleId = await seedRule(seed, {accountId: seed.cash, startDate: '2026-09-22', amount: 1200}, '2026-09-22');
    await catchUp(ruleId, TODAY);
    const made = (await expensesOf(ruleId)).sort((a, b) => a.date.localeCompare(b.date));
    expect(made.map(e => e.date.slice(0, 10))).toEqual(['2026-09-22', '2026-10-22', '2026-11-22']);
    const october = made[1];
    if (!october) {
      throw new Error('no October entry');
    }
    await updateRule(ruleId, {accountId: sbi, amount: 900, title: 'Gym plus'}, TODAY, {fromEntryId: october.id});
    const after = (await expensesOf(ruleId)).sort((a, b) => a.date.localeCompare(b.date));
    expect(after.map(e => [e.date.slice(0, 10), e.accountId, e.amount, e.title])).toEqual([
      ['2026-09-22', seed.cash, 1200, expect.any(String)],
      ['2026-10-22', sbi, 900, 'Gym plus'],
      ['2026-11-22', sbi, 900, 'Gym plus'],
    ]);
    expect(after[0]?.title).not.toBe('Gym plus');
  });

  it('REC-1 an edit opened from the rule itself (no entry) changes no made entry', async () => {
    const ruleId = await seedRule(seed, {accountId: seed.cash, startDate: '2026-11-01', amount: 500}, '2026-11-01');
    await materialiseDue(seed.userId, TODAY);
    await updateRule(ruleId, {accountId: sbi}, TODAY);
    expect((await expensesOf(ruleId)).map(e => e.accountId)).toEqual([seed.cash]);
  });
});

describe('rule edits: every field the form shows', () => {
  const loadForm = async (ruleId: string) => {
    const view = await renderHookInApp(() => useRuleForm(ruleId));
    await waitFor(() => expect(view.result.current.loaded).not.toBeNull());
    return view.result;
  };

  it('title, amount, varies, end date and reminder are saved', async () => {
    const ruleId = await seedRule(seed, {startDate: '2026-12-01'}, TODAY);
    const form = await loadForm(ruleId);
    await act(async () => {
      form.current.setTitle('  House rent ');
      form.current.setAmount('19000.5');
      form.current.setEndDate('2027-06-01');
      form.current.setRemindDaysBefore(3);
    });
    await act(async () => form.current.save());
    expect(await getRuleById(ruleId)).toMatchObject({
      title: 'House rent',
      amount: 19000.5,
      endDate: '2027-06-01',
      remindDaysBefore: 3,
    });
    const again = await loadForm(ruleId);
    await act(async () => again.current.setVaries(true));
    await act(async () => again.current.save());
    expect((await getRuleById(ruleId))?.amount).toBeNull();
  });

  it('category and cadence/interval/start are saved; a new schedule restarts from today', async () => {
    const bills = await services.createCategory('Bills', seed.userId, 'receipt', '#222222', 'expense');
    // The form saves only a category it offers (audit 2026-12-24, B169): the store knows it, as in the app.
    await store.dispatch(fetchCategories());
    const ruleId = await seedRule(seed, {startDate: '2026-11-01'}, '2026-11-01');
    const form = await loadForm(ruleId);
    await act(async () => {
      form.current.setCategoryId(bills);
      form.current.setCadence('weekly');
      form.current.setIntervalCount(2);
      form.current.setStartPicker('2026-11-24T09:00:00');
    });
    await act(async () => form.current.save());
    const saved = await getRuleById(ruleId);
    expect(saved).toMatchObject({categoryId: bills, cadence: 'weekly', interval: 2, startDate: '2026-11-24'});
    expect(saved?.nextRun).toBe('2026-11-24');
  });

  it('a transfer rule: the to-account is saved; the same account on both ends is refused', async () => {
    const ruleId = await seedRule(
      seed,
      {target: 'transfer', title: 'Card bill', categoryId: '', accountId: seed.bank, toAccountId: seed.card},
      TODAY,
    );
    pickerAnswers(sbi);
    const form = await loadForm(ruleId);
    await act(async () => form.current.pickAccount('to'));
    await act(async () => form.current.save());
    expect((await getRuleById(ruleId))?.toAccountId).toBe(sbi);
    await expect(updateRule(ruleId, {toAccountId: seed.bank}, TODAY)).rejects.toThrow('sameAccount');
  });

  it('pause makes nothing and shows nothing coming; resume brings it back', async () => {
    const ruleId = await seedRule(seed, {startDate: '2026-11-25'}, TODAY);
    await setRulePaused(ruleId, true);
    expect(await getUpcoming(seed.userId, TODAY, 7)).toEqual([]);
    expect((await materialiseDue(seed.userId, '2026-11-26' as IsoDay)).written).toBe(0);
    await setRulePaused(ruleId, false, TODAY);
    expect((await getUpcoming(seed.userId, TODAY, 7)).map(u => u.day)).toEqual(['2026-11-25']);
  });

  it('delete keeps the entries it made as ordinary entries', async () => {
    const ruleId = await seedRule(seed, {startDate: '2026-11-01'}, '2026-11-01');
    await materialiseDue(seed.userId, TODAY);
    const [made] = await expensesOf(ruleId);
    await deleteRule(ruleId);
    expect(await getRuleById(ruleId)).toBeNull();
    const after = await database.get<Expense>('expenses').find(made?.id ?? '');
    expect(after.recurringId).toBeNull();
  });
});

describe('making entries: materialise, catch-up, skip, confirm', () => {
  it('materialiseDue is idempotent and dates the entry on the rule day at 09:00 on the rule account', async () => {
    const ruleId = await seedRule(seed, {startDate: '2026-11-01'}, '2026-11-01');
    await materialiseDue(seed.userId, TODAY);
    await materialiseDue(seed.userId, TODAY);
    const made = await expensesOf(ruleId);
    expect(made.map(e => [e.date, e.amount, e.accountId])).toEqual([['2026-11-01T09:00:00', 18000, seed.bank]]);
    expect((await getRuleById(ruleId))?.nextRun).toBe('2026-12-01');
  });

  it('a fixed rule several behind waits for a decision; catch-up fills every missed one', async () => {
    const ruleId = await seedRule(seed, {cadence: 'weekly', startDate: '2026-11-01', amount: 100}, '2026-11-01');
    const run = await materialiseDue(seed.userId, TODAY);
    expect(run.behind).toEqual([{ruleId, title: 'Rent', missed: 4}]);
    expect(await expensesOf(ruleId)).toHaveLength(0);
    expect(await catchUp(ruleId, TODAY)).toBe(4);
    expect((await getRuleById(ruleId))?.nextRun).toBe('2026-11-29');
  });

  it('"start from today" skips the missed ones and makes nothing', async () => {
    const ruleId = await seedRule(seed, {cadence: 'weekly', startDate: '2026-11-01'}, '2026-11-01');
    await startFromToday(ruleId, TODAY);
    expect((await getRuleById(ruleId))?.nextRun).toBe('2026-11-22');
    expect(await expensesOf(ruleId)).toHaveLength(0);
  });

  it('a varying rule asks; confirm records the typed amount; a stale confirm is refused', async () => {
    const ruleId = await seedRule(seed, {amount: null, startDate: '2026-11-20'}, '2026-11-20');
    const run = await materialiseDue(seed.userId, TODAY);
    expect(run.asks.map(a => [a.ruleId, a.index, a.day])).toEqual([[ruleId, 0, '2026-11-20']]);
    await confirmOccurrence(ruleId, 0, 742.5);
    const made = await expensesOf(ruleId);
    expect(made.map(e => [e.amount, e.accountId])).toEqual([[742.5, seed.bank]]);
    await expect(confirmOccurrence(ruleId, 0, 10)).rejects.toThrow('notWaiting');
  });

  it('skip moves past the waiting occurrence and records nothing', async () => {
    const ruleId = await seedRule(seed, {amount: null, startDate: '2026-11-20'}, '2026-11-20');
    await skipOccurrence(ruleId, 0);
    expect((await getRuleById(ruleId))?.nextRun).toBe('2026-12-20');
    expect(await expensesOf(ruleId)).toHaveLength(0);
  });

  it('a monthly rule on the 31st falls on 30 Nov and 31 Dec', async () => {
    const ruleId = await seedRule(seed, {startDate: '2026-10-31'}, '2026-10-31');
    expect((await getDueThrough(seed.userId, TODAY, '2026-12-31' as IsoDay)).map(d => d.day)).toEqual([
      '2026-11-30',
      '2026-12-31',
    ]);
    expect(ruleId).toBeTruthy();
  });

  it('an end date stops the rule: nothing after it is coming', async () => {
    await seedRule(seed, {cadence: 'weekly', startDate: '2026-11-23', endDate: '2026-12-01'}, TODAY);
    expect((await getUpcoming(seed.userId, TODAY, 30)).map(u => u.day)).toEqual(['2026-11-23', '2026-11-30']);
  });

  it('income and transfer rules make their rows on their accounts', async () => {
    const salary = await services.createCategory('Salary', seed.userId, 'wallet', '#00aa00', 'income');
    const inRule = await seedRule(
      seed,
      {target: 'income', title: 'Pay', categoryId: salary, accountId: sbi, startDate: '2026-11-22'},
      TODAY,
    );
    const moveRule = await seedRule(
      seed,
      {
        target: 'transfer',
        title: 'SIP',
        categoryId: '',
        accountId: seed.bank,
        toAccountId: seed.fund,
        startDate: TODAY,
      },
      TODAY,
    );
    await materialiseDue(seed.userId, TODAY);
    const incomes = await database.get<Income>('incomes').query(Q.where('recurring_id', inRule)).fetch();
    const moves = await database.get<Transfer>('transfers').query(Q.where('recurring_id', moveRule)).fetch();
    expect(incomes.map(i => [i.date, i.accountId])).toEqual([[TODAY, sbi]]);
    expect(moves.map(m => [m.fromAccountId, m.toAccountId])).toEqual([[seed.bank, seed.fund]]);
  });
});

describe('Paid from Coming up', () => {
  it('REC-2 an entry recorded with Paid is linked to its rule (repeat mark, "which to edit" ask)', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    const ruleId = await seedRule(seed, {accountId: seed.cash, startDate: '2026-11-25', amount: 199}, TODAY);
    const [due] = await getUpcoming(seed.userId, TODAY, 7);
    if (!due) {
      throw new Error('no occurrence coming');
    }
    const {result} = await renderHookInApp(() => useComingUpActions());
    await act(async () =>
      result.current.paid({
        due,
        title: due.title,
        category: undefined,
        account: 'Cash',
        toAccount: '',
        when: '',
        actionable: true,
        paysBill: false,
      }),
    );
    expect((await getRuleById(ruleId))?.nextRun).toBe('2026-12-25'); // the rule did move on
    const made = await expensesOf(ruleId); // the entry carries the rule's recurring_id
    expect(made.map(e => [e.date.slice(0, 10), e.accountId, e.amount])).toEqual([[TODAY, seed.cash, 199]]);
  });
});

describe('the add form Repeat path (saveRepeating)', () => {
  it('today is the first occurrence: one entry, not two, and the rule waits on next month', async () => {
    await saveRepeating(
      seed.userId,
      {target: 'expense', title: 'Gym', categoryId: seed.snacks, accountId: sbi, amount: 1200},
      {cadence: 'monthly', day: TODAY, endDate: null},
    );
    const [rule] = await getRules(seed.userId);
    const made = await expensesOf(rule?.id ?? '');
    expect(made.map(e => [e.date, e.accountId])).toEqual([['2026-11-22T09:00:00', sbi]]);
    expect(rule?.nextRun).toBe('2026-12-22');
  });

  it('through useExpenseForm with Pro: the picked account goes on the rule and its entry', async () => {
    await act(async () => setEntitlement({state: 'subscribed'}));
    pickerAnswers(sbi);
    const {result} = await renderHookInApp(() => useExpenseForm());
    await waitFor(() => expect(result.current.account.shown).toBe(true));
    await act(async () => {
      result.current.setExpenseTitle('Gym');
      result.current.setExpenseAmount('1200');
      result.current.setCreatedAt(`${TODAY}T10:00:00`);
      result.current.repeat.setChoice('monthly');
    });
    await act(async () => result.current.account.pick());
    const category = result.current.categories.find(c => c.id === seed.snacks);
    if (!category) {
      throw new Error('no category');
    }
    await act(async () => result.current.toggleCategorySelection(category));
    await act(async () => result.current.save());
    const [rule] = await getRules(seed.userId);
    expect(rule?.accountId).toBe(sbi);
    expect((await expensesOf(rule?.id ?? '')).map(e => e.accountId)).toEqual([sbi]);
  });

  it('a repeat dated in the past makes every occurrence up to today', async () => {
    await saveRepeating(
      seed.userId,
      {target: 'expense', title: 'Milk', categoryId: seed.snacks, accountId: seed.cash, amount: 60},
      {cadence: 'weekly', day: '2026-11-01' as IsoDay, endDate: null},
    );
    const [rule] = await getRules(seed.userId);
    expect((await expensesOf(rule?.id ?? '')).map(e => e.date.slice(0, 10)).sort()).toEqual([
      '2026-11-01',
      '2026-11-08',
      '2026-11-15',
      '2026-11-22',
    ]);
  });
});
