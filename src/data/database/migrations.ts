import {schemaMigrations, createTable, addColumns, unsafeExecuteSql} from '@nozbe/watermelondb/Schema/migrations';
import {
  EXPENSES_ACCOUNT_DATE_INDEX_SQL,
  EXPENSES_TITLE_KEY_INDEX_SQL,
  EXPENSES_USER_DATE_INDEX_SQL,
  INCOMES_ACCOUNT_DATE_INDEX_SQL,
  REFUNDS_ACCOUNT_DATE_INDEX_SQL,
  STATUS_INDEXES_SQL,
} from './indexes';
import {TIMESTAMP_COLUMNS, V5_TABLES} from './v5Tables';
import {
  ACCOUNT_KIND_COLUMN,
  DEBTS_ACCOUNT_COLUMN,
  DEBTS_FLOW_COLUMN,
  MONTH_START_DAY_COLUMN,
  RECURRING_ID_COLUMN,
  V6_TABLES,
} from './v6Tables';
import {V5_BACKFILL_SQL} from './v5Backfill';

/**
 * v6 data step (audit 2026-11-29 H1, owner answer 2): every debt row from
 * before 3.0 names no account and was read against the default account, so
 * it is stamped with that account's id once, and a later change of default
 * moves nothing. The lookup is the read rule's (positionSumsQuery.ts): the
 * user's live default; with none the row stays as it is. Touches only rows
 * with no account, so a retried step changes nothing. Columns but
 * `account_id` are left as they were (`updated_at` too: no user edit).
 */
const V6_DEBT_ACCOUNT_SQL =
  'update debts set account_id = (select a.id from accounts a where a.user_id = debts.user_id and a.is_default = 1' +
  " and a._status is not 'deleted' limit 1) where (account_id is null or account_id = '') and exists (select 1" +
  " from accounts a where a.user_id = debts.user_id and a.is_default = 1 and a._status is not 'deleted');";

export const migrations = schemaMigrations({
  migrations: [
    {
      // 3.0: additive (ZERO_SYSTEM_DESIGN.md §10.2): new tables, optional columns, indexes, and
      // one data step: existing debts get their default account's id (V6_DEBT_ACCOUNT_SQL, H1).
      // It runs in the migration's transaction and touches only rows with no account, so a
      // retry changes nothing.
      //
      // CLOSED (launch item A-01, 2026-12-12): this block is what 3.0.0 runs, and closed testers
      // keep their database into production, so a step added here would never run for them.
      // Never append to it or change a step, a column or an index it names: ANY later schema
      // change is a new block, toVersion 7, with schema.ts at version 7. Search and tags (plan
      // P13) are not in schema 6. Two frozen files hold it to this, and a test fails if either
      // differs (__tests__/sqlite/schemaUpgradePaths.bun.test.ts): fixtures/schema-v6-3.0.0.sql
      // (what a fresh 3.0.0 install runs) and fixtures/migration-v5-to-v6-3.0.0.sql (these steps).
      toVersion: 6,
      steps: [
        ...V6_TABLES.map(table => createTable(table)),
        addColumns({table: 'debts', columns: [DEBTS_ACCOUNT_COLUMN]}),
        // P9: the rule a row was made from (transfers have it from their own create above).
        addColumns({table: 'expenses', columns: [RECURRING_ID_COLUMN]}),
        addColumns({table: 'incomes', columns: [RECURRING_ID_COLUMN]}),
        // P11: the day the user's month starts on (existing users get null: the 1st).
        addColumns({table: 'users', columns: [MONTH_START_DAY_COLUMN]}),
        // Held and owed (A2): the user's own label for an account (existing accounts get null).
        addColumns({table: 'accounts', columns: [ACCOUNT_KIND_COLUMN]}),
        unsafeExecuteSql(
          EXPENSES_ACCOUNT_DATE_INDEX_SQL + INCOMES_ACCOUNT_DATE_INDEX_SQL + REFUNDS_ACCOUNT_DATE_INDEX_SQL,
        ),
        // H1: after the column exists. Every debt row names an account from here on.
        unsafeExecuteSql(V6_DEBT_ACCOUNT_SQL),
        // D-M (NEW-1): a let-go settlement names its expense or money in. Existing rows get null:
        // no released build wrote let-go pairs (settle-up is new in 3.0), and none is guessed.
        addColumns({table: 'debts', columns: [DEBTS_FLOW_COLUMN]}),
      ],
    },
    {
      // 2.8: the last migration that rewrites rows (ZERO_SYSTEM_DESIGN.md §10).
      // New tables, new columns, then ONE idempotent SQL string that creates
      // each user's default account and backfills every row. addColumns
      // writes '' / 0 / null into new columns (never NULL for required ones),
      // so the backfill matches those values; a retried migration is a no-op.
      toVersion: 5,
      steps: [
        ...V5_TABLES.map(table => createTable(table)),
        addColumns({
          table: 'expenses',
          columns: [{name: 'account_id', type: 'string', isIndexed: true}, ...TIMESTAMP_COLUMNS],
        }),
        addColumns({
          table: 'categories',
          columns: [
            {name: 'kind', type: 'string', isIndexed: true},
            {name: 'sort_order', type: 'number'},
            ...TIMESTAMP_COLUMNS,
          ],
        }),
        ...['users', 'currencies', 'debtors', 'debts', 'budgets'].map(table =>
          addColumns({table, columns: TIMESTAMP_COLUMNS}),
        ),
        unsafeExecuteSql(V5_BACKFILL_SQL),
        // An index only (2.8 categorise from history): no row changes.
        unsafeExecuteSql(EXPENSES_TITLE_KEY_INDEX_SQL),
      ],
    },
    {
      // 2.7.1: indexes only, no data or column change (backups stay envelope v4).
      // The composite index makes month/day queries an index range; the two
      // status indexes are the ones the no-op v2 step below left out.
      toVersion: 4,
      steps: [unsafeExecuteSql(EXPENSES_USER_DATE_INDEX_SQL + STATUS_INDEXES_SQL)],
    },
    {
      toVersion: 3,
      steps: [
        createTable({
          name: 'budgets',
          columns: [
            {name: 'user_id', type: 'string', isIndexed: true},
            {name: 'category_id', type: 'string', isOptional: true, isIndexed: true},
            {name: 'amount', type: 'number'},
            {name: 'month', type: 'string', isIndexed: true},
            {name: 'budget_type', type: 'string'},
          ],
        }),
      ],
    },
    {
      // Intended to index category_status / debtor_status.
      toVersion: 2,
      steps: [
        // NO-OP, and knowingly so. WatermelonDB does NOT recreate indexes for
        // existing tables on a version bump — `isIndexed` in schema.ts only
        // takes effect when a table is created, i.e. on fresh installs.
        // Devices upgraded from v1 therefore lack these two indexes. The
        // tables are small enough that it does not matter in practice; if it
        // ever does, add an explicit `unsafeExecuteSql('CREATE INDEX IF NOT
        // EXISTS ...')` step to the NEXT migration rather than editing this
        // one (already-applied migrations never re-run).
      ],
    },
  ],
});
