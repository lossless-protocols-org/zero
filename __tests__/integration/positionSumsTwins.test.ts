/**
 * The two twins of an account's sums run on the SAME rows and must agree:
 * the JavaScript path (positionSums.ts, what jest's LokiJS runs) and the
 * SQL the device runs (positionSumsQuery.ts). Every row the services wrote
 * to LokiJS is copied, as stored, into a real SQLite database built from the
 * app's schema (node's own `node:sqlite`), and the statement is run there.
 * Audit 2026-11-29 H1: no test ran both on one set of rows. Covers the H1
 * scenario before and after the default account changes, and a damaged row
 * with no account (read against the default by both, so nothing crashes).
 */
import {encodeSchema} from '@nozbe/watermelondb/adapters/sqlite/encodeSchema';
import {database} from '../../src/data/database/database';
import type {Debt} from '../../src/data/database/models/Debt';
import {schema} from '../../src/data/database/schema';
import {afterCheckSumsAt, flowSumsAt} from '../../src/data/services/positionSums';
import {
  afterCheckSumsArgs,
  afterCheckSumsSql,
  positionSumsArgs,
  positionSumsSql,
  type PositionSumsRow,
} from '../../src/data/services/positionSumsQuery';
import {createAccount, setDefaultAccount} from '../../src/data/services/accountService';
import {createDebt} from '../../src/data/services/debtService';
import {createTransfer} from '../../src/data/services/transferService';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import * as services from '../harness/services';

// node's built-in SQLite (Node 22). Required here, not imported: jest's resolver
// knows only the builtins that also exist without the `node:` scheme.
interface SqliteStatement {
  run: (...args: Array<string | number | null>) => unknown;
  get: (...args: Array<string | number | null>) => unknown;
}
interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}
// It prints node's one "experimental" warning; that line is node's, not a failure.
const {DatabaseSync} = jest.requireActual<{DatabaseSync: new (path: string) => SqliteDatabase}>('node:sqlite');

const TABLES = ['accounts', 'expenses', 'refunds', 'incomes', 'transfers', 'debts'] as const;
const DAYS = ['2026-11-04', '2026-11-05', '2026-11-08', '2026-11-30'];

/** Every row LokiJS holds, inserted as stored into a fresh SQLite database of the app's schema. */
const toSqlite = async (): Promise<SqliteDatabase> => {
  const db = new DatabaseSync(':memory:');
  db.exec(encodeSchema(schema));
  for (const table of TABLES) {
    // unsafeFetchRaw is typed any[]: raw rows are plain column → value records.
    const rows = (await database.get(table).query().unsafeFetchRaw()) as Array<Record<string, unknown>>;
    for (const row of rows) {
      // LokiJS adds its own keys ($loki, meta); only the table's columns are copied.
      const columns = ['id', '_status', '_changed', ...Object.keys(schema.tables[table]?.columns ?? {})];
      const values = columns.map(column => {
        const value = row[column] ?? null;
        return typeof value === 'boolean' ? Number(value) : (value as string | number | null); // raw columns hold only these
      });
      db.prepare(`insert into ${table} (${columns.join(', ')}) values (${columns.map(() => '?').join(', ')})`).run(
        ...values,
      );
    }
  }
  return db;
};

const sqlSums = (db: SqliteDatabase, userId: string, accountId: string, after: string | null): number[] => {
  const row = db
    .prepare(positionSumsSql(DAYS.length))
    .get(...positionSumsArgs(userId, accountId, after, DAYS)) as PositionSumsRow; // one row of s0…s(n−1)
  return DAYS.map((_, i) => Math.round(row[`s${i}`] ?? 0));
};

const expectTwinsAgree = async (userId: string, accountIds: readonly string[]): Promise<Record<string, number[]>> => {
  const db = await toSqlite();
  const sums: Record<string, number[]> = {};
  for (const accountId of accountIds) {
    for (const after of [null, '2026-11-04']) {
      const js = await flowSumsAt(userId, accountId, after, DAYS);
      expect({accountId, after, sums: sqlSums(db, userId, accountId, after)}).toEqual({accountId, after, sums: js});
      if (after === null) {
        sums[accountId] = js;
      }
    }
    // Ruling A1's sums of one day's rows made in a created_at range: here each whole day, so every row counts.
    const windows = DAYS.map(day => ({day, from: 0, to: Number.MAX_SAFE_INTEGER}));
    const row = db
      .prepare(afterCheckSumsSql(windows.length))
      .get(...afterCheckSumsArgs(userId, accountId, windows)) as PositionSumsRow; // one row of w0…w(n−1)
    expect({accountId, windows: DAYS.map((_, i) => Math.round(row[`w${i}`] ?? 0))}).toEqual({
      accountId,
      windows: await afterCheckSumsAt(userId, accountId, windows),
    });
  }
  db.close();
  return sums;
};

const u = (n: number) => n * 10_000;
let seed: AccountsSeed;
let savings = '';
let ravi = '';

beforeEach(async () => {
  seed = await seedAccounts();
  savings = await createAccount(seed.userId, {
    name: 'Savings',
    type: 'bank',
    openingBalance: 7000,
    openingDate: '2026-11-08',
    icon: 'landmark',
    color: '#224466',
  });
  ravi = await services.createDebtor('Ravi', seed.userId, 'user', 'Person', '#222222');
});

it('H1: the lend stays on the account that was default when it was written; both twins say so, before and after', async () => {
  await setDefaultAccount(seed.bank);
  await createDebt(seed.userId, 1000, 'Lent', ravi, '2026-11-05T10:00:00', 'Lend');
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.fund,
    amount: 200,
    date: '2026-11-04',
    note: '',
  });
  const all = [seed.cash, seed.bank, seed.card, seed.fund, savings];
  // HDFC: −200 on the 4th, −1,000 on the 5th (the lend). Every other account: only the fund's +200.
  const before = await expectTwinsAgree(seed.userId, all);
  expect(before[seed.bank]).toEqual([u(-200), u(-1200), u(-1200), u(-1200)]);
  expect(before[seed.fund]).toEqual([u(200), u(200), u(200), u(200)]);
  expect(before[savings]).toEqual([0, 0, 0, 0]);

  await setDefaultAccount(savings);
  const after = await expectTwinsAgree(seed.userId, all);
  expect(after).toEqual(before);
});

it('a damaged row with no account is read against the default by both twins, and follows a default change', async () => {
  await database.write(async () => {
    await database.get<Debt>('debts').create(d => {
      d.description = 'damaged';
      d.amount = 300;
      d.debtorId = ravi;
      d.userId = seed.userId;
      d.date = '2026-11-05T09:00:00';
      d.type = 'Borrow';
      d.accountId = null;
    });
  });
  const all = [seed.cash, seed.bank, savings];
  const onCash = await expectTwinsAgree(seed.userId, all);
  expect(onCash[seed.cash]).toEqual([0, u(300), u(300), u(300)]);
  expect(onCash[seed.bank]).toEqual([0, 0, 0, 0]);
  await setDefaultAccount(savings);
  const onSavings = await expectTwinsAgree(seed.userId, all);
  expect(onSavings[seed.cash]).toEqual([0, 0, 0, 0]);
  expect(onSavings[savings]).toEqual([0, u(300), u(300), u(300)]);
});
