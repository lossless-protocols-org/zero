/**
 * The migrations' shape as jest sees it (LokiJS skips SQL steps; what they do
 * to rows is proved on real SQLite in __tests__/sqlite/schemaUpgradePaths.bun.test.ts):
 * the one-time stamp of debt rows with their default account (audit
 * 2026-11-29 H1) is a step of the still-open v6 block, after the column it
 * fills exists, and the shipped v5 migration is unchanged.
 */
import {migrations} from '../../../../src/data/database/migrations';
import {V5_BACKFILL_SQL} from '../../../../src/data/database/v5Backfill';
import {EXPENSES_TITLE_KEY_INDEX_SQL} from '../../../../src/data/database/indexes';

const stepsOf = (version: number) => migrations.sortedMigrations.find(m => m.toVersion === version)?.steps ?? [];
const sqlOf = (version: number) => stepsOf(version).flatMap(step => (step.type === 'sql' ? [step.sql] : []));

it('v6 stamps debts with no account, once, after debts get the column, and only those rows', () => {
  const steps = stepsOf(6);
  const stamp = steps.findIndex(step => step.type === 'sql' && step.sql.startsWith('update debts set account_id'));
  const column = steps.findIndex(step => step.type === 'add_columns' && step.table === 'debts');
  expect(column).toBeGreaterThanOrEqual(0);
  expect(stamp).toBeGreaterThan(column);
  const sql = sqlOf(6).find(text => text.startsWith('update debts')) ?? '';
  expect(sql).toContain("where (account_id is null or account_id = '')");
  expect(sql).toContain('a.is_default = 1');
});

it('the shipped v5 migration runs exactly its backfill and its index, and no debt stamp', () => {
  expect(sqlOf(5)).toEqual([V5_BACKFILL_SQL, EXPENSES_TITLE_KEY_INDEX_SQL]);
  expect(sqlOf(5).join('')).not.toContain('update debts set account_id');
});
