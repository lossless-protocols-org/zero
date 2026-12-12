/**
 * Test-only: balances, net worth and Kept worked out the slow, obvious way,
 * from every row in the database, by replaying each account's history in
 * order with a running balance. Written apart from src/domain/positions on
 * purpose: the services are checked against a second reading of the rules,
 * not against their own code.
 *
 * The rules it replays (ZERO_SYSTEM_DESIGN.md §2.1): money in is incomes,
 * refunds, transfers in and borrowings through the account; money out is
 * expenses, transfers out and lendings; a debt row with no account goes
 * through the default account (§19 G2); the opening balance is a starting
 * count, so the Opening amount is dated at the start: the count less the
 * entries up to its day (no day: the count itself; thesis Rule 3); with a
 * day, the starting count is the earliest standing count, the form's or a
 * Check balance dated before it ("Starting count"); a count (the form's
 * starting count included) replaces the running balance (two on a day: the
 * one made last). Ruling A1 (fix run F1): each day's events are replayed in
 * the order they were made. A row made on its own day (device-local date of
 * created_at) sits at that moment, any other row first; a count made on its
 * own day sits at that moment, any other count last (the end of its day); on
 * a tie the row goes first.
 */
import {epochFromIsoDate} from '../../src/domain/isoEpoch';
import {database} from '../../src/data/database/database';

type Raw = Record<string, unknown>;

const all = async (table: string): Promise<Raw[]> => database.get(table).query().unsafeFetchRaw();

const units = (amount: unknown): number => Math.round(Number(amount) * 10_000);
const dayOf = (date: unknown): string => String(date).slice(0, 10);
const isBorrow = (type: unknown): boolean => String(type).trim().toLowerCase().startsWith('borrow');
/** Whether epoch ms `at` falls on `day` by the device's clock. */
/** A1: a created_at stamped from the row's own date (v5 upgrade, restore) is never "made after". */
const isLegacy = (date: unknown, at: number): boolean => at === epochFromIsoDate(String(date));
const madeOn = (day: string, at: number): boolean => {
  const made = new Date(at);
  const local = `${made.getFullYear()}-${String(made.getMonth() + 1).padStart(2, '0')}-${String(made.getDate()).padStart(2, '0')}`;
  return Number.isFinite(at) && local === day;
};

export interface OracleData {
  accounts: Raw[];
  /** Per account: [day, units, created_at] events (money in positive). */
  events: Map<string, Array<{day: string; units: number; createdAt: number; legacy: boolean}>>;
  checkpoints: Map<string, Raw[]>;
  debts: Raw[];
  flows: {expenses: Raw[]; refunds: Raw[]; incomes: Raw[]};
}

export const readOracle = async (): Promise<OracleData> => {
  const [accounts, expenses, refunds, incomes, transfers, debts, checkpoints] = await Promise.all(
    ['accounts', 'expenses', 'refunds', 'incomes', 'transfers', 'debts', 'checkpoints'].map(all),
  );
  const events = new Map<string, Array<{day: string; units: number; createdAt: number; legacy: boolean}>>();
  const push = (accountId: unknown, row: Raw, value: number) => {
    const key = String(accountId);
    const createdAt = Number(row['created_at']);
    const event = {day: dayOf(row['date']), units: value, createdAt, legacy: isLegacy(row['date'], createdAt)};
    events.set(key, [...(events.get(key) ?? []), event]);
  };
  for (const row of expenses ?? []) push(row['account_id'], row, -units(row['amount']));
  for (const row of refunds ?? []) push(row['account_id'], row, units(row['amount']));
  for (const row of incomes ?? []) push(row['account_id'], row, units(row['amount']));
  for (const row of transfers ?? []) {
    push(row['from_account_id'], row, -units(row['amount']));
    push(row['to_account_id'], row, units(row['amount']));
  }
  const defaultId = (accounts ?? []).find(a => a['is_default'] === true || a['is_default'] === 1)?.['id'];
  for (const row of debts ?? []) {
    const through = row['account_id'] || defaultId;
    if (through) push(through, row, (isBorrow(row['type']) ? 1 : -1) * units(row['amount']));
  }
  const byAccount = new Map<string, Raw[]>();
  for (const row of checkpoints ?? []) {
    const key = String(row['account_id']);
    byAccount.set(key, [...(byAccount.get(key) ?? []), row]);
  }
  return {
    accounts: accounts ?? [],
    events,
    checkpoints: byAccount,
    debts: debts ?? [],
    flows: {expenses: expenses ?? [], refunds: refunds ?? [], incomes: incomes ?? []},
  };
};

/** Units at the end of `asOf`, by replay. */
export const oracleBalance = (data: OracleData, account: Raw, asOf: string): number => {
  const id = String(account['id']);
  const openingDay = account['opening_date'] ? String(account['opening_date']) : null;
  const openingUnits = units(account['opening_balance']);
  const history = data.events.get(id) ?? [];
  const events = history.filter(e => e.day <= asOf);
  // A starting count as of a day is a count on that day; a Check balance made that day stands over it.
  const allCounts: Raw[] = [
    ...(openingDay === null
      ? []
      : [
          // First of its day, but made with the account (A1 reads it as a check made then).
          {
            id: '',
            date: openingDay,
            balance: account['opening_balance'],
            created_at: Number.MIN_SAFE_INTEGER,
            made_at: Number(account['created_at']),
          },
        ]),
    ...(data.checkpoints.get(id) ?? []),
  ];
  const countsOn = (day: string): Raw[] =>
    allCounts
      .filter(c => dayOf(c['date']) === day)
      .sort(
        (a, b) => Number(a['created_at']) - Number(b['created_at']) || String(a['id']).localeCompare(String(b['id'])),
      );
  const standingOn = (day: string): Raw | undefined => countsOn(day).pop();
  const checkpoints = allCounts.filter(c => dayOf(c['date']) <= asOf);
  const days = [...new Set([...events.map(e => e.day), ...checkpoints.map(c => dayOf(c['date']))])].sort();
  // Dated at the start: the starting count (the earliest standing count by day) less every entry up to its day.
  // No day: the count itself, at the start.
  const startDay = openingDay === null ? null : allCounts.map(c => dayOf(c['date'])).sort()[0];
  const start = startDay === undefined || startDay === null ? undefined : standingOn(startDay);
  // A1: the rows of the start's day made after it are not inside it.
  const madeAt = (count: Raw): number => Number(count['made_at'] ?? count['created_at']);
  /** When a count was made on its own day and is not legacy-stamped: its A1 moment; otherwise null. */
  const momentOf = (count: Raw): number | null => {
    const at = madeAt(count);
    return madeOn(dayOf(count['date']), at) && !isLegacy(count['date'], at) ? at : null;
  };
  const madeAfter = (count: Raw, e: {day: string; createdAt: number; legacy: boolean}): boolean => {
    const at = momentOf(count);
    return at !== null && !e.legacy && madeOn(e.day, e.createdAt) && e.createdAt > at;
  };
  let running =
    startDay && start
      ? units(start['balance']) -
        history
          .filter(e => e.day <= startDay && !(e.day === startDay && madeAfter(start, e)))
          .reduce((s, e) => s + e.units, 0)
      : openingUnits;
  for (const day of days) {
    const timeline = [
      ...events
        .filter(e => e.day === day)
        .map(e => ({
          key: madeOn(day, e.createdAt) && !e.legacy ? e.createdAt : -Infinity,
          tie: 0,
          order: 0,
          apply: (b: number) => b + e.units,
        })),
      ...countsOn(day).map((c, order) => ({
        key: momentOf(c) ?? Infinity,
        tie: 1,
        order,
        apply: () => units(c['balance']),
      })),
    ].sort((a, b) => (a.key !== b.key ? (a.key < b.key ? -1 : 1) : a.tie - b.tie || a.order - b.order));
    for (const event of timeline) {
      running = event.apply(running);
    }
  }
  return running;
};

/** Units: every account's balance, less what is owed (borrowings), plus what is owed to you (lendings). */
export const oracleNetWorth = (data: OracleData, asOf: string): number =>
  data.accounts.reduce((sum, account) => sum + oracleBalance(data, account, asOf), 0) -
  data.debts
    .filter(d => dayOf(d['date']) <= asOf)
    .reduce((sum, d) => sum + (isBorrow(d['type']) ? 1 : -1) * units(d['amount']), 0);

/** Units: money in − (expenses − refunds) dated after `after` up to `upTo`. */
export const oracleKept = (data: OracleData, after: string, upTo: string): number => {
  const inRange = (rows: Raw[]) => rows.filter(r => dayOf(r['date']) > after && dayOf(r['date']) <= upTo);
  const sum = (rows: Raw[]) => rows.reduce((s, r) => s + units(r['amount']), 0);
  return sum(inRange(data.flows.incomes)) - sum(inRange(data.flows.expenses)) + sum(inRange(data.flows.refunds));
};
