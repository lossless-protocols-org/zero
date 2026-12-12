/**
 * Ruling A1 (fix run F1, F113/F114): a row dated on a check's day counts after
 * the check when both were made that day and the row later, which reads each
 * row's `created_at`. A backup → restore round trip must therefore keep every
 * `created_at` and every balance exactly: expenses, money in, moves, lends and
 * checks, including a check with rows made after it on its day and a row
 * back-dated onto a checked day the next morning.
 */
import {Platform} from 'react-native';
import RNFS from 'react-native-fs';
import {database} from '../../src/data/database/database';
import {importAllData} from '../../src/data/services/importService';
import {getAllData} from '../../src/data/services/getService';
import {validateExportEnvelope} from '../../src/data/backup/export/validate';
import {upgradeExportData} from '../../src/data/backup/export/upgrader';
import {exportJson} from '../../src/data/backup/export/exportFiles';
import {acceptCheckpoint} from '../../src/data/services/checkpointService';
import {createTransfer} from '../../src/data/services/transferService';
import {createExpense} from '../../src/data/services/expenseService';
import {getAccountCounts, getNetWorth} from '../../src/data/services/netWorthService';
import {seedAccounts} from '../harness/accountsSeed';
import * as services from '../harness/services';

const writeFile = jest.mocked(RNFS.writeFile);

const exportFile = async (): Promise<string> => {
  writeFile.mockClear();
  jest.replaceProperty(Platform, 'OS', 'android');
  const outcome = await exportJson({
    getAllData,
    handleExportResult: async () => {},
    requestStoragePermission: async () => true,
    requestStorageViaDialog: async () => {},
    shareTitle: 'Export',
    noUserMessage: 'no user',
    invalidRowMessage: (detail: string) => detail,
  });
  expect(outcome).toBe('saved');
  const contents = writeFile.mock.calls[0]?.[1];
  if (typeof contents !== 'string') {
    throw new Error('nothing was written');
  }
  return contents;
};

const TABLES = ['expenses', 'incomes', 'transfers', 'debts', 'checkpoints'] as const;

/** Every row's day, amount and created_at, as a sorted list per table (ids are minted afresh on restore). */
const stamps = async () =>
  Object.fromEntries(
    await Promise.all(
      TABLES.map(async table => {
        // unsafeFetchRaw is typed any[]; these columns exist on every table listed.
        const rows = (await database.get(table).query().unsafeFetchRaw()) as Array<{
          date: string;
          created_at: number;
          amount?: number;
          balance?: number;
        }>;
        return [table, rows.map(r => `${r.date}|${r.amount ?? r.balance}|${r.created_at}`).sort()] as const;
      }),
    ),
  );

const balances = async (userId: string, accountIds: readonly string[], day: string) => {
  const worth = await getNetWorth(userId, day);
  const counts = await Promise.all(accountIds.map(id => getAccountCounts(userId, id)));
  return {
    total: worth.total,
    accounts: worth.accounts.map(a => `${a.name}:${a.balance}`).sort(),
    counts: counts.map(list => list.map(c => `${c.date}:${c.balance}:${c.gap}`)),
  };
};

describe('backup → restore keeps when each row was made', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('keeps every created_at and every balance identical', async () => {
    const at = (day: number, hour: number) => new Date(2026, 10, day, hour, 0, 0).getTime();
    jest.useFakeTimers({now: at(9, 8), advanceTimers: true});
    const seed = await seedAccounts();
    const salary = await services.createCategory('Salary', seed.userId, 'wallet', '#333333', 'income');
    const riya = await services.createDebtor('Riya', seed.userId, 'user', 'Friends', '#222222');

    jest.setSystemTime(at(10, 9));
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4000, date: '2026-11-10', note: ''});
    jest.setSystemTime(at(10, 10));
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.cash,
      amount: 100,
      date: '2026-11-10',
      note: '',
    });
    jest.setSystemTime(at(10, 11));
    await createExpense(seed.userId, 'Lunch', 40, '', seed.snacks, '2026-11-10T11:00:00', {accountId: seed.bank});
    jest.setSystemTime(at(10, 12));
    await services.createIncome(seed.userId, {
      categoryId: salary,
      amount: 700,
      date: '2026-11-10',
      note: '',
      accountId: seed.bank,
    });
    jest.setSystemTime(at(10, 13));
    await services.createDebt(seed.userId, 300, '', riya, '2026-11-10T13:00:00', 'Lend', {accountId: seed.bank});
    // Made the next morning, dated on the checked day: a back-dated row.
    jest.setSystemTime(at(11, 8));
    await createExpense(seed.userId, 'Forgot', 25, '', seed.snacks, '2026-11-10T07:00:00', {accountId: seed.bank});
    await acceptCheckpoint(seed.userId, {accountId: seed.card, balance: -1600, date: '2026-11-11', note: ''});

    const ids = [seed.bank, seed.cash, seed.card];
    const before = {rows: await stamps(), on10: await balances(seed.userId, ids, '2026-11-10')};
    const beforeLater = await balances(seed.userId, ids, '2026-11-30');

    const envelope = JSON.parse(await exportFile()) as unknown;
    const validation = validateExportEnvelope(envelope);
    if (!validation.success || !validation.data) {
      throw new Error(validation.error ?? 'exported file did not validate');
    }
    await importAllData(upgradeExportData(validation.data));

    const [user] = await services.getAllUsers();
    const userId = user?.id ?? '';
    const accounts = (await getNetWorth(userId, '2026-11-30')).accounts;
    const idOf = (name: string) => accounts.find(a => a.name === name)?.accountId ?? '';
    const restoredIds = [idOf('HDFC'), idOf('Cash'), idOf('Amex')];
    expect(restoredIds.every(Boolean)).toBe(true);

    expect(await stamps()).toEqual(before.rows);
    expect(await balances(userId, restoredIds, '2026-11-10')).toEqual(before.on10);
    expect(await balances(userId, restoredIds, '2026-11-30')).toEqual(beforeLater);
  });
});
