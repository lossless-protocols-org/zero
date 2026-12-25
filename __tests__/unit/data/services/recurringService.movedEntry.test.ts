/**
 * Audit 2026-12-24 (B113, case CU-128): an entry a rule made, moved by the user onto a later day
 * the rule falls due on, is not that day's occurrence. The rule's own cursor (`nextIndex`) says
 * what was made (the row and the move are one batch), so the occurrence is still written: asked
 * and confirmed for a rule that varies, made by the run for a fixed one. Real LokiJS database.
 */
import {database} from '../../../../src/data/database/database';
import {
  catchUp,
  confirmOccurrence,
  createRule,
  getRuleById,
  materialiseDue,
  type RuleFields,
} from '../../../../src/data/services/recurringService';
import {updateExpenseById} from '../../../../src/data/services/expenseService';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';
import type {IsoDay} from '../../../../src/domain/types';

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
});

const d = (day: string) => day as IsoDay; // the suite's days are written as YYYY-MM-DD
const tutor = (more: Partial<RuleFields> = {}): RuleFields => ({
  target: 'expense',
  title: 'Tutor',
  categoryId: seed.snacks,
  accountId: seed.bank,
  toAccountId: null,
  amount: null,
  cadence: 'weekly',
  interval: 1,
  startDate: '2026-11-29',
  endDate: null,
  remindDaysBefore: null,
  ...more,
});
const made = async (ruleId: string) =>
  ((await database.get('expenses').query().unsafeFetchRaw()) as Array<Record<string, unknown>>)
    .filter(row => row['recurring_id'] === ruleId)
    .map((row): [string, number] => [String(row['date']).slice(0, 10), Number(row['amount'])])
    .sort((x, y) => x[0].localeCompare(y[0]) || x[1] - y[1]);
/** "Just this one": the entry's own date changes, the rule does not. */
const moveTo = async (ruleId: string, day: string) => {
  const [row] = (await database.get('expenses').query().unsafeFetchRaw()) as Array<Record<string, unknown>>;
  await updateExpenseById(String(row?.['id']), undefined, undefined, undefined, undefined, `${day}T09:00:00`);
  expect(await made(ruleId)).toHaveLength(1);
};

it('a varying rule: the amount typed for the day is written beside the entry moved onto it', async () => {
  const id = await createRule(seed.userId, tutor(), d('2026-11-29'));
  await confirmOccurrence(id, 0, 1450);
  await moveTo(id, '2026-12-06');
  expect((await materialiseDue(seed.userId, d('2026-12-06'))).asks).toEqual([
    expect.objectContaining({ruleId: id, index: 1, day: '2026-12-06'}),
  ]);
  await confirmOccurrence(id, 1, 900);
  expect(await made(id)).toEqual([
    ['2026-12-06', 900],
    ['2026-12-06', 1450],
  ]);
  expect(await getRuleById(id)).toMatchObject({nextIndex: 2, nextRun: '2026-12-13'});
});

it('a fixed rule: the run still makes the day an earlier entry was moved onto', async () => {
  const id = await createRule(seed.userId, tutor({amount: 1200}), d('2026-11-29'));
  expect((await materialiseDue(seed.userId, d('2026-11-29'))).written).toBe(1);
  await moveTo(id, '2026-12-06');
  expect((await materialiseDue(seed.userId, d('2026-12-06'))).written).toBe(1);
  expect(await made(id)).toEqual([
    ['2026-12-06', 1200],
    ['2026-12-06', 1200],
  ]);
  // A second run on the same day makes nothing more: the rule has moved on.
  expect((await materialiseDue(seed.userId, d('2026-12-06'))).written).toBe(0);
  expect(await made(id)).toHaveLength(2);
});

it('"Add them" makes every missed day, also one an earlier entry was moved onto', async () => {
  const id = await createRule(seed.userId, tutor({amount: 1200}), d('2026-11-29'));
  await materialiseDue(seed.userId, d('2026-11-29'));
  await moveTo(id, '2026-12-13');
  expect(await catchUp(id, d('2026-12-13'))).toBe(2);
  expect((await made(id)).map(([day]) => day)).toEqual(['2026-12-06', '2026-12-13', '2026-12-13']);
});
