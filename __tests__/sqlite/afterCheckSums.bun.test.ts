/**
 * Ruling A1 (fix run F1; F113, F114) on real SQLite: a check made on its own
 * day is the balance when it was made, so the rows of its day made after it
 * count after it. The SQL (positionSumsQuery.afterCheckSums*) and the oracle
 * (domain/positions: countsAfterCheck, balanceOn) must give the same balance
 * and the same gap on every day, including a back-dated check, a row
 * back-dated onto a checked day, and legacy rows stamped from their date at
 * the v5 upgrade or a restore. Runs under `bun test` only.
 */
// describe/it/expect are bun globals, typed here through @types/jest.
import {Database} from 'bun:sqlite';
import {encodeSchema} from '@nozbe/watermelondb/adapters/sqlite/encodeSchema';
import {schema} from '../../src/data/database/schema';
import {
  afterCheckSumsArgs,
  afterCheckSumsSql,
  positionSumsArgs,
  positionSumsSql,
} from '../../src/data/services/positionSumsQuery';
import {
  balanceOn,
  compareCheckpoints,
  countsAfterCheck,
  effectiveGap,
  madeAfterWindow,
  startOfLocalDay,
  type CheckpointPoint,
  type FlowsBetween,
} from '../../src/domain/positions';
import {epochFromIsoDate} from '../../src/domain/isoEpoch';

const USER = 'u1';
const BANK = 'bank';
const CASH = 'cash';
const HOUR = 3_600_000;
/**
 * A moment on `day` by the device's clock, as the app stamps a row it writes: Date.now(), with its
 * milliseconds. A legacy stamp (the date read as UTC) is a whole second, so a fixture at a whole hour
 * whose date string names that hour IS a legacy stamp wherever local time is UTC (UTC, London in
 * winter), and A1 rightly keeps it inside every check. The 250 ms keeps app-made rows app-made in every zone.
 */
const at = (day: string, hour: number) => startOfLocalDay(day) + hour * HOUR + 250;
const units = (amount: number) => Math.round(amount * 10_000);

const db = new Database(':memory:');
db.exec(encodeSchema(schema));
for (const [id, isDefault] of [
  [CASH, 1],
  [BANK, 0],
] as const) {
  db.prepare(
    `insert into accounts (id, _changed, _status, user_id, name, type, currency, opening_balance, sort_order, account_status, is_default, icon, color) values (?, '', 'created', ?, ?, 'cash', 'INR', 0, 0, 1, ?, 'w', '#000000')`,
  ).run(id, USER, id, isDefault);
}

/** Every row as stored, with its effect on the bank in units: the reference. */
const events: Array<{date: string; units: number; createdAt: number}> = [];
let n = 0;
const insert = (table: string, createdAt: number, columns: Record<string, string | number | null>) => {
  const names = ['id', '_changed', '_status', 'user_id', 'created_at', 'updated_at', ...Object.keys(columns)];
  db.prepare(`insert into ${table} (${names.join(', ')}) values (${names.map(() => '?').join(', ')})`).run(
    `r${n++}`,
    '',
    'created',
    USER,
    createdAt,
    createdAt,
    ...Object.values(columns),
  );
};
const spend = (date: string, amount: number, createdAt: number, account = BANK) => {
  insert('expenses', createdAt, {title: 't', amount, description: '', category_id: 'c', date, account_id: account});
  if (account === BANK) events.push({date, units: -units(amount), createdAt});
};

const D = '2026-11-10';
const B = '2026-11-12'; // checked on the 14th: a back-dated check
// Before the check of D, after it, and at the same moment (inside it).
spend(`${D}T08:00:00`, 30, at(D, 8));
spend(`${D}T10:00:00`, 40, at(D, 10));
spend(`${D}T09:00:00`, 7, at(D, 9));
// Money in, a refund, both moves and both debt kinds after the check of D.
insert('incomes', at(D, 11), {category_id: 'c', account_id: BANK, amount: 500, date: D, note: ''});
events.push({date: D, units: units(500), createdAt: at(D, 11)});
insert('refunds', at(D, 12), {expense_id: 'x', account_id: BANK, amount: 5, date: D, note: ''});
events.push({date: D, units: units(5), createdAt: at(D, 12)});
insert('transfers', at(D, 13), {from_account_id: BANK, to_account_id: CASH, amount: 100, date: D, note: ''});
events.push({date: D, units: -units(100), createdAt: at(D, 13)});
insert('transfers', at(D, 14), {from_account_id: CASH, to_account_id: BANK, amount: 60, date: D, note: ''});
events.push({date: D, units: units(60), createdAt: at(D, 14)});
insert('debts', at(D, 15), {amount: 300, description: '', debtor_id: 'p', date: D, type: 'Lend', account_id: BANK});
events.push({date: D, units: -units(300), createdAt: at(D, 15)});
insert('debts', at(D, 16), {amount: 80, description: '', debtor_id: 'p', date: D, type: 'Borrow', account_id: BANK});
events.push({date: D, units: units(80), createdAt: at(D, 16)});
// A row back-dated onto D, made the next morning: inside the check.
spend(`${D}T07:00:00`, 25, at('2026-11-11', 8));
// Legacy rows, stamped from their date as the v5 upgrade and a restore do (read as UTC).
spend(D, 11, epochFromIsoDate(D) ?? NaN);
// A legacy row with a time: its stamp is 12:00 UTC, on D in the afternoon east of UTC. Still never after a check.
spend(`${D}T12:00:00`, 17, epochFromIsoDate(`${D}T12:00:00`) ?? NaN);
spend('2026-11-11', 13, epochFromIsoDate('2026-11-11') ?? NaN);
// Rows on B, before and after the back-dated check was made (both inside it).
spend(B, 50, at(B, 9));
spend(B, 60, at('2026-11-14', 10));
// Rows that must never count: another account, a deleted row, another user's row.
spend(D, 999, at(D, 18), CASH);
spend(D, 777, at(D, 19));
events.pop();
db.exec(`update expenses set _status = 'deleted' where amount = 777`);
db.prepare(
  `insert into incomes (id, _changed, _status, user_id, created_at, updated_at, category_id, account_id, amount, date, note) values ('other', '', 'created', 'u2', ?, ?, 'c', ?, 5, ?, '')`,
).run(at(D, 20), at(D, 20), BANK, D);

const checks = (
  [
    {id: 'd', date: D, balanceUnits: units(1000), createdAt: at(D, 9), kind: 'adjustment'},
    {id: 'b', date: B, balanceUnits: units(2000), createdAt: at('2026-11-14', 9), kind: 'adjustment'},
    {id: 'z', date: '2026-11-20', balanceUnits: units(1500), createdAt: at('2026-11-20', 23), kind: 'adjustment'},
  ] satisfies CheckpointPoint[]
).sort(compareCheckpoints);

const sqlFlows =
  (): FlowsBetween =>
  (after, upTo): number => {
    if (after !== null && after >= upTo) return 0;
    const row = db.query(positionSumsSql(1)).get(...positionSumsArgs(USER, BANK, after, [upTo])) as Record<
      string,
      number
    >;
    return Math.round(row['s0'] ?? 0);
  };
const jsFlows: FlowsBetween = (after, upTo) =>
  events
    .filter(e => (after === null || e.date.slice(0, 10) > after) && e.date.slice(0, 10) <= upTo)
    .reduce((s, e) => s + e.units, 0);

const sqlAfter = (ordered: readonly CheckpointPoint[]): CheckpointPoint[] => {
  const windows = ordered.flatMap(c => {
    const window = madeAfterWindow(c);
    return window ? [{c, window}] : [];
  });
  const row = db.query(afterCheckSumsSql(windows.length)).get(
    ...afterCheckSumsArgs(
      USER,
      BANK,
      windows.map(w => w.window),
    ),
  ) as Record<string, number>;
  const byId = new Map(windows.map((w, i) => [w.c.id, Math.round(row[`w${i}`] ?? 0)]));
  return ordered.map(c => (byId.has(c.id) ? {...c, afterUnits: byId.get(c.id)} : c));
};
const jsAfter = (ordered: readonly CheckpointPoint[]): CheckpointPoint[] =>
  ordered.map(c => ({
    ...c,
    afterUnits: events.filter(e => countsAfterCheck(c, e)).reduce((s, e) => s + e.units, 0),
  }));

describe('rows made after a check on its day, in SQLite', () => {
  it('only a check made on its own day has a window', () => {
    expect(checks.map(c => madeAfterWindow(c) !== null)).toEqual([true, false, true]);
  });

  it('the SQL adds exactly the rows the oracle counts after the check', () => {
    const sql = sqlAfter(checks);
    expect(sql.map(c => c.afterUnits ?? 0)).toEqual(jsAfter(checks).map(c => c.afterUnits ?? 0));
    // After the 09:00 check of D: −40 + 500 + 5 − 100 + 60 − 300 + 80. Not the 08:00, 09:00 or back-dated
    // rows, and never a legacy row, in any time zone (A1: legacy data keeps its balances).
    expect(sql[0]?.afterUnits).toBe(units(-40 + 500 + 5 - 100 + 60 - 300 + 80));
  });

  // In Kolkata 01:00 on D is before 00:00 UTC (05:30 local), so both legacy stamps of D fall after it.
  it('a check made early on its day never takes a legacy row of that day', () => {
    const early: CheckpointPoint[] = [
      {id: 'e', date: D, balanceUnits: units(1000), createdAt: at(D, 1), kind: 'adjustment'},
    ];
    const sql = sqlAfter(early);
    expect(sql.map(c => c.afterUnits)).toEqual(jsAfter(early).map(c => c.afterUnits));
    expect(sql[0]?.afterUnits).toBe(units(-30 - 40 - 7 + 500 + 5 - 100 + 60 - 300 + 80));
    expect(countsAfterCheck(early[0] as CheckpointPoint, {date: D, createdAt: epochFromIsoDate(D) ?? NaN})).toBe(false);
  });

  it('a legacy check (stamped from its date) has no window', () => {
    expect(madeAfterWindow({date: D, createdAt: epochFromIsoDate(D) ?? NaN})).toBeNull();
  });

  it('balances and gaps agree with the oracle on every day', () => {
    const sql = sqlAfter(checks);
    const js = jsAfter(checks);
    for (const day of ['2026-11-09', D, '2026-11-11', B, '2026-11-13', '2026-11-20', '2026-11-30']) {
      expect(balanceOn(sql, {units: 0}, sqlFlows(), day)).toBe(balanceOn(js, {units: 0}, jsFlows, day));
    }
    // The back-dated check on B holds both rows of B, made before and after it.
    expect(balanceOn(sql, {units: 0}, sqlFlows(), B)).toBe(units(2000));
    sql.forEach((_, i) => {
      expect(effectiveGap(sql, i, {units: 0}, sqlFlows())).toBe(effectiveGap(js, i, {units: 0}, jsFlows));
    });
  });

  it('each part reads an index range of one day', () => {
    const windows = checks.flatMap(c => madeAfterWindow(c) ?? []);
    const plan = (
      db
        .query(`EXPLAIN QUERY PLAN ${afterCheckSumsSql(windows.length)}`)
        .all(...afterCheckSumsArgs(USER, BANK, windows)) as Array<{detail: string}>
    )
      .map(r => r.detail)
      .join(' | ');
    expect(plan).not.toMatch(/\bSCAN (expenses|refunds|incomes|transfers|debts)\b(?! USING)/);
    expect(plan).toContain('expenses_user_id_account_id_date');
    expect(plan).toContain('transfers_user_id_to_account_id_date');
  });
});
