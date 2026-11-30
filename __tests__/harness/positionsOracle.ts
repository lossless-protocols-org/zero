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
 * starting count included) replaces the running balance at the end of its
 * day (two on a day: the one made last).
 */
import {database} from '../../src/data/database/database';

type Raw = Record<string, unknown>;

const all = async (table: string): Promise<Raw[]> => database.get(table).query().unsafeFetchRaw();

const units = (amount: unknown): number => Math.round(Number(amount) * 10_000);
const dayOf = (date: unknown): string => String(date).slice(0, 10);
const isBorrow = (type: unknown): boolean => String(type).trim().toLowerCase().startsWith('borrow');

export interface OracleData {
  accounts: Raw[];
  /** Per account: [day, units] events (money in positive). */
  events: Map<string, Array<{day: string; units: number}>>;
  checkpoints: Map<string, Raw[]>;
  debts: Raw[];
  flows: {expenses: Raw[]; refunds: Raw[]; incomes: Raw[]};
}

export const readOracle = async (): Promise<OracleData> => {
  const [accounts, expenses, refunds, incomes, transfers, debts, checkpoints] = await Promise.all(
    ['accounts', 'expenses', 'refunds', 'incomes', 'transfers', 'debts', 'checkpoints'].map(all),
  );
  const events = new Map<string, Array<{day: string; units: number}>>();
  const push = (accountId: unknown, date: unknown, value: number) => {
    const key = String(accountId);
    events.set(key, [...(events.get(key) ?? []), {day: dayOf(date), units: value}]);
  };
  for (const row of expenses ?? []) push(row['account_id'], row['date'], -units(row['amount']));
  for (const row of refunds ?? []) push(row['account_id'], row['date'], units(row['amount']));
  for (const row of incomes ?? []) push(row['account_id'], row['date'], units(row['amount']));
  for (const row of transfers ?? []) {
    push(row['from_account_id'], row['date'], -units(row['amount']));
    push(row['to_account_id'], row['date'], units(row['amount']));
  }
  const defaultId = (accounts ?? []).find(a => a['is_default'] === true || a['is_default'] === 1)?.['id'];
  for (const row of debts ?? []) {
    const through = row['account_id'] || defaultId;
    if (through) push(through, row['date'], (isBorrow(row['type']) ? 1 : -1) * units(row['amount']));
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
      : [{id: '', date: openingDay, balance: account['opening_balance'], created_at: Number.MIN_SAFE_INTEGER}]),
    ...(data.checkpoints.get(id) ?? []),
  ];
  const standingOn = (day: string): Raw | undefined =>
    allCounts
      .filter(c => dayOf(c['date']) === day)
      .sort(
        (a, b) => Number(a['created_at']) - Number(b['created_at']) || String(a['id']).localeCompare(String(b['id'])),
      )
      .pop();
  const checkpoints = allCounts.filter(c => dayOf(c['date']) <= asOf);
  const days = [...new Set([...events.map(e => e.day), ...checkpoints.map(c => dayOf(c['date']))])].sort();
  // Dated at the start: the starting count (the earliest standing count by day) less every entry up to its day.
  // No day: the count itself, at the start.
  const startDay = openingDay === null ? null : allCounts.map(c => dayOf(c['date'])).sort()[0];
  const start = startDay === undefined || startDay === null ? undefined : standingOn(startDay);
  let running =
    startDay && start
      ? units(start['balance']) - history.filter(e => e.day <= startDay).reduce((s, e) => s + e.units, 0)
      : openingUnits;
  for (const day of days) {
    running += events.filter(e => e.day === day).reduce((s, e) => s + e.units, 0);
    const last = standingOn(day);
    if (last) {
      running = units(last['balance']);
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
