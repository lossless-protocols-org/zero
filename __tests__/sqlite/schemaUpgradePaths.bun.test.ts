/**
 * Every database generation ever shipped must upgrade to the current schema
 * in one step with its rows intact, because Play and the App Store deliver
 * a release to all of them at once: schema 1 (2.0: no status indexes),
 * schema 2 (2.1–2.4.2: no budgets table), schema 3 (2.6.x), schema 4
 * (2.7.1: composite index) and schema 5 (2.8).
 *
 * Every "before" database here is the exact SQL a fresh install of that
 * release ran, frozen from its tag and md5-checked (launch item A-09): none is
 * rebuilt from today's files, so a later edit to a shared definition cannot
 * make the test agree with itself. How each was derived, and the re-derive
 * that proves it: references/qa/launch-3.0/A-09/ (fixtures/README.md here).
 * Since v5 (2.8) the backfill is also checked by VALUE: a structure-only
 * comparison passes even when every UPDATE is a silent no-op. The test runs
 * exactly what the SQLite adapter runs on a device (`stepsForMigration`
 * encoded by `encodeMigrationSteps`) and compares the result with a fresh
 * install. Runs under `bun test` only.
 *
 * Schema 6 (3.0.0) is CLOSED (launch item A-01): today's schema.ts and the
 * toVersion 6 migration block must equal their frozen copies. A change to
 * either is a new schema version, 7, with its own block and fixture.
 */
// describe/it/expect are bun globals, typed here through @types/jest.
import {Database} from 'bun:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {stepsForMigration} from '@nozbe/watermelondb/Schema/migrations/stepsForMigration';
import {encodeMigrationSteps, encodeSchema} from '@nozbe/watermelondb/adapters/sqlite/encodeSchema';
import {schema} from '../../src/data/database/schema';
import {migrations} from '../../src/data/database/migrations';
import {V6_TABLES} from '../../src/data/database/v6Tables';
import {epochFromIsoDate} from '../../src/domain/isoEpoch';
import {positionSumsArgs, positionSumsSql} from '../../src/data/services/positionSumsQuery';

interface SchemaRow {
  name: string;
  sql: string;
}

type Historic = 1 | 2 | 3 | 4 | 5;

const V6_TABLE_NAMES = new Set(V6_TABLES.map(t => t.name));

/**
 * The fresh-install SQL of every release that changed the schema, encoded once from that
 * release's own schema file and never edited; the checksum guards each against an edit by hand.
 * Schema 1 has no tag: it is commit 30feea9, the last one before the bump to 2 (package 2.0,
 * versionCode 2). Schema 6 is 3.0.0's.
 */
const FROZEN_SCHEMAS: Readonly<Record<Historic | 6, {file: string; md5: string}>> = {
  1: {file: 'schema-v1-2.0.sql', md5: '21c46f5720c76b907941cccc22f7340a'},
  2: {file: 'schema-v2-2.4.2.sql', md5: 'c5632443ad3ed77a0776c4068b00c5d5'},
  3: {file: 'schema-v3-2.6.7.sql', md5: '905844672a66034d0d089f85d9dfa4e1'},
  4: {file: 'schema-v4-2.7.1.sql', md5: 'cb15f692cee1ea805b66f4acd3176d05'},
  5: {file: 'schema-v5-2.8.0.sql', md5: '7058c06cb22384587318c2960a10d8c1'},
  6: {file: 'schema-v6-3.0.0.sql', md5: '6785678471d2ba41800b61e36cc448d6'},
};
/** The SQL 3.0.0 runs on a 2.8 database: the toVersion 6 block, encoded as the adapter does. */
const FROZEN_V6_MIGRATION = {file: 'migration-v5-to-v6-3.0.0.sql', md5: '54acb16cc90a0442e26b7bd3e94dceb0'};

/** A frozen file's text, refused if its checksum is not the recorded one. */
const frozen = ({file, md5}: {file: string; md5: string}): string => {
  const sql = readFileSync(path.join(__dirname, 'fixtures', file), 'utf8');
  expect({file, md5: createHash('md5').update(sql).digest('hex')}).toEqual({file, md5});
  return sql;
};

/** A file's statements: its three comment lines dropped, then split as SQLite would run them. */
const statements = (sql: string): string[] =>
  sql
    .split('\n')
    .filter(line => !line.startsWith('--'))
    .join('\n')
    .split(';')
    .map(statement => statement.trim())
    .filter(Boolean);

/** The v5 tables' rows, as 2.8 writes them (ids as createUser and the v5 backfill give them). */
const V5_SAMPLE_ROWS: Record<string, string> = {
  accounts:
    "insert into accounts (id, _changed, _status, user_id, name, type, currency, opening_balance, opening_date, is_default, account_status, sort_order, icon, color, created_at, updated_at) values ('acct_u1', '', 'created', 'u1', 'Cash', 'cash', 'INR', 0, null, 1, 1, 0, 'wallet', '#6E8B3D', 1, 1)",
  refunds:
    "insert into refunds (id, _changed, _status, user_id, expense_id, account_id, amount, date, note, created_at, updated_at) values ('r1', '', 'created', 'u1', 'e1', 'acct_u1', 2.5, '2026-10-06T10:00:00', 'cold', 2, 2)",
  incomes:
    "insert into incomes (id, _changed, _status, user_id, category_id, account_id, amount, date, note, created_at, updated_at) values ('i1', '', 'created', 'u1', 'inc_u1', 'acct_u1', 50000, '2026-10-01', 'Salary', 3, 3)",
};

const SAMPLE_ROWS: Record<string, string> = {
  users: "insert into users (id, _changed, _status, username, email) values ('u1', '', 'created', 'Ravi', '')",
  categories:
    "insert into categories (id, _changed, _status, name, category_status, user_id, icon, color) values ('c1', '', 'created', 'Food', 1, 'u1', 'pizza', '#654321')",
  expenses:
    "insert into expenses (id, _changed, _status, title, amount, description, category_id, user_id, date) values ('e1', '', 'created', 'Lunch', 12.5, null, 'c1', 'u1', '2026-10-05T12:00:00')",
  currencies:
    "insert into currencies (id, _changed, _status, code, symbol, name, user_id) values ('cu1', '', 'created', 'INR', '₹', 'Indian Rupee', 'u1')",
  debtors:
    "insert into debtors (id, _changed, _status, title, type, debtor_status, user_id, icon, color) values ('d1', '', 'created', 'Rohit', 'Person', 1, 'u1', 'user', '#3A85B5')",
  debts:
    "insert into debts (id, _changed, _status, description, amount, debtor_id, user_id, date, type) values ('db1', '', 'created', 'Dinner', 500, 'd1', 'u1', '2026-10-05T20:00:00', 'borrow')",
  budgets:
    "insert into budgets (id, _changed, _status, user_id, category_id, amount, month, budget_type) values ('b1', '', 'created', 'u1', null, 40000, 'recurring:2026-10', 'monthly')",
};

const structure = (db: Database): SchemaRow[] =>
  db
    .query<SchemaRow>(
      "select name, sql from sqlite_master where type in ('table', 'index') and name not like 'sqlite_%' order by name",
    )
    .all();

const count = (db: Database, table: string): number =>
  db.query<{n: number}>(`select count(*) as n from ${table}`).get()?.n ?? 0;

/** The table names a database holds, apart from SQLite's and WatermelonDB's own. */
const userTables = (db: Database): string[] =>
  db
    .query<{name: string}>(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name != 'local_storage' order by name",
    )
    .all()
    .map(row => row.name);

/** A database as release `from` made it, from its frozen SQL, with one row in every table it had. */
const historicDb = (from: Historic): Database => {
  const db = new Database(':memory:');
  db.exec(frozen(FROZEN_SCHEMAS[from]));
  db.exec(`pragma user_version = ${from}`);
  for (const table of userTables(db)) {
    if (from === 5 && table in V5_SAMPLE_ROWS) {
      db.exec(V5_SAMPLE_ROWS[table] ?? '');
    } else if (SAMPLE_ROWS[table]) {
      // Tables older than v5 gained the v5 columns; their sample rows name only the old ones.
      db.exec(SAMPLE_ROWS[table] ?? '');
    }
  }
  if (from === 5) {
    // The v5 columns of the old tables, as 2.8 fills them.
    db.exec(
      "update expenses set account_id = 'acct_u1', created_at = 4, updated_at = 4;" +
        "update categories set kind = 'expense', sort_order = 10, created_at = 5, updated_at = 5;" +
        "insert into categories (id, _changed, _status, name, category_status, user_id, icon, color, kind, sort_order, created_at, updated_at) values ('inc_u1', '', 'created', 'Income', 1, 'u1', 'coins', '#3D9960', 'income', 10, 5, 5);" +
        'update users set created_at = 6, updated_at = 6; update currencies set created_at = 6, updated_at = 6;' +
        'update debtors set created_at = 6, updated_at = 6; update debts set created_at = 7, updated_at = 7;' +
        'update budgets set created_at = 8, updated_at = 8;',
    );
  }
  return db;
};

const upgrade = (db: Database, from: Historic): void => {
  const steps = stepsForMigration({migrations, fromVersion: from, toVersion: schema.version});
  expect(steps).not.toBeNull();
  // What `_setUpWithMigrations` hands the native side, then the version it writes.
  db.exec(encodeMigrationSteps(steps ?? []));
  db.exec(`pragma user_version = ${schema.version}`);
};

const one = <T>(db: Database, sql: string): T => {
  const row = db.query<T>(sql).get();
  if (row === null) {
    throw new Error(`no row for: ${sql}`);
  }
  return row;
};

const fresh = new Database(':memory:');
fresh.exec(encodeSchema(schema));
fresh.exec(`pragma user_version = ${schema.version}`);

describe('schema upgrade paths', () => {
  it('covers every shipped generation: migrations start at schema 1 and end at the current version', () => {
    expect(migrations.minVersion).toBe(1);
    expect(migrations.maxVersion).toBe(schema.version);
    expect(schema.version).toBe(6);
  });

  it.each([1, 2, 3, 4, 5] as const)('schema %i → current, with the SQL the adapter runs, keeps every row', from => {
    const db = historicDb(from);
    const before = Object.fromEntries(userTables(db).map(t => [t, count(db, t)]));
    upgrade(db, from);

    expect(structure(db)).toEqual(structure(fresh));
    expect(db.query<{user_version: number}>('pragma user_version').get()?.user_version).toBe(schema.version);
    for (const [table, n] of Object.entries(before)) {
      // v5 adds one row on purpose: each user's income category (defaultIncomeCategory.ts). v6 adds none.
      expect({table, rows: count(db, table)}).toEqual({table, rows: table === 'categories' && from < 5 ? n + 1 : n});
    }
    // The v6 tables exist and are empty: nothing is moved into them.
    for (const table of V6_TABLE_NAMES) {
      expect({table, rows: count(db, table)}).toEqual({table, rows: 0});
    }
    expect(db.query<{title: string}>("select title from expenses where id = 'e1'").get()?.title).toBe('Lunch');
    const plan = db
      .query<{detail: string}>(
        `explain query plan select * from expenses where user_id = 'u1' and date >= '2026-10-01' and date < '2026-11-01' and _status is not 'deleted'`,
      )
      .all()
      .map(r => r.detail)
      .join(' ');
    expect(plan).toContain('USING INDEX expenses_user_id_date');
    db.close();
  });

  it('the v4 migration SQL is idempotent: a retried upgrade cannot fail', () => {
    const db = new Database(':memory:');
    db.exec(frozen(FROZEN_SCHEMAS[3]));
    const sql = encodeMigrationSteps(stepsForMigration({migrations, fromVersion: 3, toVersion: 4}) ?? []);
    db.exec(sql);
    expect(() => db.exec(sql)).not.toThrow();
    db.close();
  });
});

describe('schema v5 backfill, by value (2.8)', () => {
  it.each([1, 2, 3, 4] as const)('schema %i → 5 gives every row its v5 values', from => {
    const db = historicDb(from);
    upgrade(db, from);

    // One default account per user, deterministic id, the user's currency.
    expect(
      db.query('select id, user_id, name, type, currency, is_default, account_status from accounts').all(),
    ).toEqual([
      {id: 'acct_u1', user_id: 'u1', name: 'Cash', type: 'cash', currency: 'INR', is_default: 1, account_status: 1},
    ]);

    // Every expense on it, stamped from its own date exactly as the JS import rule does.
    const expense = one<{account_id: string; created_at: number; updated_at: number}>(
      db,
      "select account_id, created_at, updated_at from expenses where id = 'e1'",
    );
    expect(expense.account_id).toBe('acct_u1');
    expect(expense.created_at).toBe(epochFromIsoDate('2026-10-05T12:00:00'));
    expect(expense.updated_at).toBe(expense.created_at);

    const category = one<{kind: string; sort_order: number}>(
      db,
      "select kind, sort_order from categories where id = 'c1'",
    );
    expect(category).toEqual({kind: 'expense', sort_order: 10});

    // Every user gets the income category money in lands in, with the id createUser gives it.
    expect(
      db.query("select id, user_id, name, kind, category_status from categories where kind = 'income'").all(),
    ).toEqual([{id: 'inc_u1', user_id: 'u1', name: 'Income', kind: 'income', category_status: 1}]);

    const debt = one<{created_at: number}>(db, "select created_at from debts where id = 'db1'");
    expect(debt.created_at).toBe(epochFromIsoDate('2026-10-05T20:00:00'));

    for (const table of ['users', 'currencies', 'debtors', 'categories', ...(from >= 3 ? ['budgets'] : [])]) {
      const stamps = one<{zeros: number}>(
        db,
        `select count(*) as zeros from ${table} where created_at = 0 or updated_at = 0`,
      );
      expect({table, zeros: stamps.zeros}).toEqual({table, zeros: 0});
    }
    db.close();
  });

  it('runs twice without error and without changing a value (a retried migration is a no-op)', () => {
    const db = historicDb(4);
    const sql = encodeMigrationSteps(stepsForMigration({migrations, fromVersion: 4, toVersion: 5}) ?? []);
    db.exec(sql);
    // A second run re-issues `alter table add`, which SQLite refuses; what the
    // adapter can repeat is the data step, so that is what must be idempotent.
    const dataStep = migrations.sortedMigrations.find(m => m.toVersion === 5)?.steps.find(step => step.type === 'sql');
    if (!dataStep || dataStep.type !== 'sql') {
      throw new Error('no v5 data step');
    }
    const snapshot = (): unknown =>
      ['accounts', 'expenses', 'categories', 'debts'].map(t => db.query(`select * from ${t} order by id`).all());
    db.exec("update expenses set created_at = 123, updated_at = 456 where id = 'e1'");
    const before = snapshot();
    expect(() => db.exec(dataStep.sql)).not.toThrow();
    expect(snapshot()).toEqual(before);
    expect(count(db, 'accounts')).toBe(1);
    db.close();
  });

  it('a user without a currency row still gets an account, with an empty currency; a garbage date gets the upgrade time', () => {
    const db = new Database(':memory:');
    db.exec(frozen(FROZEN_SCHEMAS[4]));
    db.exec(SAMPLE_ROWS['users'] ?? '');
    db.exec(
      "insert into expenses (id, _changed, _status, title, amount, description, category_id, user_id, date) values ('e9', '', 'created', 'Odd', 1, null, 'c1', 'u1', 'not a date')",
    );
    const started = Date.now() - 1000;
    upgrade(db, 4);
    expect(one<{currency: string}>(db, 'select currency from accounts').currency).toBe('');
    expect(one<{created_at: number}>(db, "select created_at from expenses where id = 'e9'").created_at).toBeGreaterThan(
      started,
    );
    db.close();
  });

  it('the JS timestamp rule equals SQLite strftime for every date shape the app has written', () => {
    const db = new Database(':memory:');
    for (const date of [
      '2026-10-05',
      '2026-10-05T12:00:00',
      '2024-02-29T23:59:59',
      '1999-12-31T00:00:00',
      '2026-11-06T07:05',
    ]) {
      const sql = one<{ms: number}>(
        db,
        `select cast(strftime('%s', substr('${date}', 1, 19)) as integer) * 1000 as ms`,
      ).ms;
      expect({date, ms: epochFromIsoDate(date)}).toEqual({date, ms: sql});
    }
    db.close();
  });
});

describe('schema v6 (3.0): additive, and every debt row stamped with its account', () => {
  const snapshot = (db: Database, tables: readonly string[], skip: Record<string, string[]> = {}) =>
    Object.fromEntries(
      tables.map(table => [
        table,
        db
          .query<Record<string, unknown>>(`select * from ${table} order by id`)
          .all()
          .map(row =>
            Object.fromEntries(Object.entries(row).filter(([column]) => !(skip[table] ?? []).includes(column))),
          ),
      ]),
    );

  it('upgrading 2.8.0’s database changes no value of any row it held but the debts’ new account, and adds no row', () => {
    const db = historicDb(5);
    const tables = userTables(db);
    const before = snapshot(db, tables);
    upgrade(db, 5);
    // Every row byte for byte, the new columns aside…
    expect(
      snapshot(db, tables, {
        debts: ['account_id', 'flow_id'],
        expenses: ['recurring_id'],
        incomes: ['recurring_id'],
        users: ['month_start_day'],
        accounts: ['kind'],
      }),
    ).toEqual(before);
    // …which are empty but one: every debt before 3.0 is stamped with the default account it was read
    // against (audit 2026-11-29 H1), so a later change of default moves nothing; no row came from a rule.
    expect(db.query('select id, account_id from debts').all()).toEqual([{id: 'db1', account_id: 'acct_u1'}]);
    expect(db.query('select recurring_id from expenses where recurring_id is not null').all()).toEqual([]);
    // D-M: no released build wrote a let-go pair, so no debt is linked, and none is guessed.
    expect(db.query('select id from debts where flow_id is not null').all()).toEqual([]);
    expect(db.query('select recurring_id from incomes where recurring_id is not null').all()).toEqual([]);
    // Held and owed (A2): no account before 3.0 had a kind of the user's own.
    expect(db.query('select kind from accounts where kind is not null').all()).toEqual([]);
    // P11: every user who upgrades keeps calendar months until they choose a day.
    expect(db.query('select month_start_day from users').all()).toEqual([{month_start_day: null}]);
    db.close();
  });

  // The adapter runs a migration and its version stamp in one transaction (WatermelonDB
  // native/shared/Database.cpp, migrate()): one that fails rolls back to schema 5 whole, and the
  // next launch runs every step again from there. So a half-applied v6 cannot exist; what could
  // meet tables that already exist is only the raw SQL, which must therefore be repeatable.
  it('the v6 SQL can run again without error or change', () => {
    const db = historicDb(5);
    upgrade(db, 5);
    const sqlSteps = migrations.sortedMigrations
      .find(m => m.toVersion === 6)
      ?.steps.filter(step => step.type === 'sql');
    expect(sqlSteps?.length).toBeGreaterThan(0);
    const before = structure(db);
    const rows = Object.fromEntries(userTables(db).map(t => [t, db.query(`select * from ${t} order by id`).all()]));
    for (const step of sqlSteps ?? []) {
      if (step.type === 'sql') {
        expect(() => db.exec(step.sql)).not.toThrow();
      }
    }
    expect(structure(db)).toEqual(before);
    expect(Object.fromEntries(userTables(db).map(t => [t, db.query(`select * from ${t} order by id`).all()]))).toEqual(
      rows,
    );
    db.close();
  });

  it.each([1, 2, 3, 4, 5] as const)('from schema %i, every debt row ends on the user’s default account', from => {
    const db = historicDb(from);
    upgrade(db, from);
    expect(db.query('select id, account_id from debts').all()).toEqual([{id: 'db1', account_id: 'acct_u1'}]);
    db.close();
  });

  it('a user with no default account keeps debts with no account; a named account is never changed', () => {
    const db = historicDb(5);
    db.exec(
      'update accounts set is_default = 0;' +
        "insert into debts (id, _changed, _status, description, amount, debtor_id, user_id, date, type, created_at, updated_at) values ('db2', '', 'created', 'x', 1, 'd1', 'u2', '2026-10-05', 'Lend', 7, 7)",
    );
    upgrade(db, 5);
    expect(db.query('select id, account_id from debts order by id').all()).toEqual([
      {id: 'db1', account_id: null},
      {id: 'db2', account_id: null},
    ]);
    db.close();
    const named = historicDb(5);
    upgrade(named, 5);
    named.exec("update debts set account_id = 'acct_other'");
    for (const step of migrations.sortedMigrations.find(m => m.toVersion === 6)?.steps ?? []) {
      if (step.type === 'sql') {
        named.exec(step.sql);
      }
    }
    expect(named.query('select account_id from debts').all()).toEqual([{account_id: 'acct_other'}]);
    named.close();
  });

  // Audit 7a: what a 2.8 upgrader's default account reads on first opening Pro. It has no opening
  // balance and no count, so it is the sum of all its history: 50,000 in (salary) − 12.5 (lunch)
  // + 2.5 (refund) + 500 (borrowed from Rohit) = 50,490. The stamp keeps that number on it when the
  // user makes another account the default.
  it('an upgrader’s default reads all its history, 50,490, and keeps it when another account becomes the default', () => {
    const db = historicDb(5);
    upgrade(db, 5);
    const balance = (accountId: string): number => {
      const row = db
        .query<Record<string, number | null>>(positionSumsSql(1))
        .get(...positionSumsArgs('u1', accountId, null, ['2026-11-29']));
      return Math.round(row?.['s0'] ?? 0) / 10_000;
    };
    expect(balance('acct_u1')).toBe(50490);
    db.exec(
      'update accounts set is_default = 0;' +
        "insert into accounts (id, _changed, _status, user_id, name, type, currency, opening_balance, opening_date, is_default, account_status, sort_order, icon, color, created_at, updated_at, kind) values ('a2', '', 'created', 'u1', 'HDFC', 'bank', 'INR', 0, null, 1, 1, 1, 'landmark', '#224466', 9, 9, null)",
    );
    expect(balance('acct_u1')).toBe(50490);
    expect(balance('a2')).toBe(0);
    db.close();
  });

  it.each([
    ['fresh', null],
    ['upgraded from 2.8.0', 5],
  ] as const)('an account balance is an index range on every table it reads (%s)', (_how, from) => {
    const db = from === null ? fresh : historicDb(from);
    if (from !== null) {
      upgrade(db, from);
    }
    const planOf = (sql: string): string =>
      db
        .query<{detail: string}>(`explain query plan ${sql}`)
        .all()
        .map(r => r.detail)
        .join(' ');
    const upTo = "user_id = 'u1' and date <= '2026-11-30' and _status is not 'deleted'";
    expect(planOf(`select amount from expenses where account_id = 'a' and ${upTo}`)).toContain(
      'expenses_user_id_account_id_date',
    );
    expect(planOf(`select amount from incomes where account_id = 'a' and ${upTo}`)).toContain(
      'incomes_user_id_account_id_date',
    );
    expect(planOf(`select amount from refunds where account_id = 'a' and ${upTo}`)).toContain(
      'refunds_user_id_account_id_date',
    );
    expect(planOf(`select amount from transfers where from_account_id = 'a' and ${upTo}`)).toContain(
      'transfers_user_id_from_account_id_date',
    );
    expect(planOf(`select amount from transfers where to_account_id = 'a' and ${upTo}`)).toContain(
      'transfers_user_id_to_account_id_date',
    );
    expect(planOf(`select balance from checkpoints where account_id = 'a' and ${upTo}`)).toContain(
      'checkpoints_user_id_account_id_date',
    );
    if (from !== null) {
      db.close();
    }
  });
});

describe('schema 6 is closed (3.0.0, launch item A-01)', () => {
  it('today’s schema.ts is the frozen 3.0.0 schema, statement for statement', () => {
    expect(schema.version).toBe(6);
    expect(statements(encodeSchema(schema))).toEqual(statements(frozen(FROZEN_SCHEMAS[6])));
  });

  it('the toVersion 6 block runs the frozen 3.0.0 SQL, statement for statement, data step included', () => {
    const steps = stepsForMigration({migrations, fromVersion: 5, toVersion: 6});
    expect(statements(encodeMigrationSteps(steps ?? []))).toEqual(statements(frozen(FROZEN_V6_MIGRATION)));
  });

  // Held without today's files at all: if both frozen files were regenerated together after a
  // change, they would still have to agree with each other and with 2.8.0's database.
  it('2.8.0’s frozen database plus the frozen 3.0.0 steps is the frozen 3.0.0 schema', () => {
    const upgraded = new Database(':memory:');
    upgraded.exec(frozen(FROZEN_SCHEMAS[5]));
    upgraded.exec(frozen(FROZEN_V6_MIGRATION));
    const installed = new Database(':memory:');
    installed.exec(frozen(FROZEN_SCHEMAS[6]));
    expect(structure(upgraded)).toEqual(structure(installed));
    upgraded.close();
    installed.close();
  });

  it('every frozen file is the one recorded: none was edited by hand', () => {
    for (const file of [...Object.values(FROZEN_SCHEMAS), FROZEN_V6_MIGRATION]) {
      frozen(file);
    }
  });
});

describe('a failed upgrade changes nothing (launch item A-09)', () => {
  const everything = (db: Database): unknown => ({
    version: db.query<{user_version: number}>('pragma user_version').get()?.user_version,
    structure: structure(db),
    rows: Object.fromEntries(userTables(db).map(t => [t, db.query(`select * from ${t} order by id`).all()])),
  });

  /**
   * The upgrade as WatermelonDB's native driver runs it (native/shared/Database.cpp `migrate`,
   * WMDatabaseDriver.java `migrate`): one transaction around the steps and the version stamp,
   * rolled back when anything in it throws. This runs the same SQL in the same order under
   * SQLite itself; the driver's own code is read, not run, here.
   */
  const migrateAsTheDriverDoes = (db: Database, sql: string, toVersion: number): void => {
    db.exec('begin transaction');
    try {
      db.exec(sql);
      db.exec(`pragma user_version = ${toVersion}`);
      db.exec('commit');
    } catch (error) {
      db.exec('rollback');
      throw error;
    }
  };

  it.each([1, 2, 3, 4, 5] as const)(
    'from schema %i: when the last statement fails, the database is as it was, at its old version',
    from => {
      const db = historicDb(from);
      const before = everything(db);
      const sql = encodeMigrationSteps(stepsForMigration({migrations, fromVersion: from, toVersion: 6}) ?? []);
      // Every real step has run by the time this one fails: tables made, columns added, rows rewritten.
      expect(() =>
        migrateAsTheDriverDoes(db, `${sql}insert into no_such_table (id) values ('x');`, schema.version),
      ).toThrow(/no such table/);
      expect(everything(db)).toEqual(before);
      // And the next launch, which starts again from the old version, succeeds on it.
      migrateAsTheDriverDoes(db, sql, schema.version);
      expect(structure(db)).toEqual(structure(fresh));
      expect(db.query<{user_version: number}>('pragma user_version').get()?.user_version).toBe(6);
      db.close();
    },
  );

  it('the check can see a half-applied upgrade: without the transaction the same failure leaves new tables behind', () => {
    const db = historicDb(5);
    const before = everything(db);
    const sql = encodeMigrationSteps(stepsForMigration({migrations, fromVersion: 5, toVersion: 6}) ?? []);
    expect(() => db.exec(`${sql}insert into no_such_table (id) values ('x');`)).toThrow(/no such table/);
    expect(everything(db)).not.toEqual(before);
    db.close();
  });
});
