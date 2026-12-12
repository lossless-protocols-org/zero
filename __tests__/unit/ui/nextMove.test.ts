/**
 * The next bill or repayment that repeats into an owed account, and its line
 * (design audit 2026-12, D15: one helper for Debts' rows and the account
 * screen).
 */
import type {RuleData} from '../../../src/data/services/recurringService';
import {nextMoveInto, ruleLineOf} from '../../../src/ui/nextMove';

jest.mock('../../../src/platform/dateFormat', () => ({formatDisplayDate: (day: string) => day}));

const t = ((key: string, options: Record<string, string> = {}) =>
  [key, ...Object.values(options)].join('|')) as unknown as Parameters<typeof ruleLineOf>[3]; // a stand-in t: key and values

const rule = (more: Partial<RuleData>): RuleData =>
  ({
    id: 'r',
    target: 'transfer',
    toAccountId: 'loan',
    nextRun: '2026-12-20',
    status: 'active',
    amount: 12832,
    ...more,
  }) as RuleData; // only the fields these helpers read

const format = (amount: number) => `₹${amount}`;

it('picks the soonest active move into the account', () => {
  const rules = [
    rule({id: 'later', nextRun: '2027-01-04'}),
    rule({id: 'paused', nextRun: '2026-12-10', status: 'paused'}),
    rule({id: 'other', nextRun: '2026-12-11', toAccountId: 'card'}),
    rule({id: 'soon', nextRun: '2026-12-15'}),
    rule({id: 'spend', nextRun: '2026-12-12', target: 'expense'}),
  ];
  expect(nextMoveInto(rules, 'loan')?.id).toBe('soon');
  expect(nextMoveInto(rules, 'nowhere')).toBeUndefined();
});

it('says a repayment or a bill, its amount and day, or that it is due or varies', () => {
  const today = '2026-12-05';
  expect(ruleLineOf(rule({}), false, today, t, format)).toBe('debtsTab.repayment|₹12832|2026-12-20');
  expect(ruleLineOf(rule({}), true, today, t, format)).toBe('debtsTab.bill|₹12832|2026-12-20');
  expect(ruleLineOf(rule({amount: null}), false, today, t, format)).toBe('debtsTab.repaymentVaries|2026-12-20');
  expect(ruleLineOf(rule({nextRun: '2026-12-01'}), true, today, t, format)).toBe('debtsTab.billDue|2026-12-01');
  // A caller that shows "needs you" as its own chip gets only when it was due.
  expect(ruleLineOf(rule({nextRun: '2026-12-01'}), false, today, t, format, 'tag')).toBe(
    'debtsTab.repaymentWasDue|2026-12-01',
  );
});
