/**
 * QA 2026-11-22, data and settings, logic layer: the JSON backup (v6) and its
 * restore. A rich record (richRecord.ts) touching every table is exported,
 * wiped and restored; the data part must come back byte for byte and every
 * figure must be the same. Older files (the legacy fixtures and the currency
 * set in __tests__/fixtures/currency-backups), wrong, corrupt and too-new files through the
 * onboarding restore hook; the encrypted backup's JSON (what the automatic
 * backup hands the vault) restored through the passphrase path; the CSV;
 * delete all data; a currency change. Real LokiJS database and services; the
 * picker, file reads and the native vault are stand-ins.
 *
 * Bug ids (references/qa/bugs/data-settings.md) are in the names of it.failing cases.
 */
import fs from 'node:fs';
import path from 'node:path';
import {act} from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import {pick} from '@react-native-documents/picker';
import {database} from '../../src/data/database/database';
import {importAllData} from '../../src/data/services/importService';
import {countAllRecords, deleteAllData} from '../../src/data/services/deleteService';
import {getAllUsers} from '../../src/data/services/userService';
import {getCurrencyByUserId, updateCurrencyById} from '../../src/data/services/currencyService';
import {articulate, getAccountBalance, getNetWorth} from '../../src/data/services/netWorthService';
import {getMonthSummary} from '../../src/data/services/periodSummaryService';
import {getRules} from '../../src/data/services/recurringService';
import {createCategory, softDeleteCategoryById} from '../../src/data/services/categoryService';
import {createExpense} from '../../src/data/services/expenseService';
import {entriesToCsv} from '../../src/data/backup/export/csv';
import {isEnvelopeTooNew, CURRENT_EXPORT_VERSION} from '../../src/data/backup/export/format';
import {generateUniqueKey} from '../../src/data/backup/export/key';
import {loadBackupFile} from '../../src/data/backup/import/loadBackupFile';
import {periodFor} from '../../src/domain/period';
import {useExistingUser} from '../../src/features/onboarding/screens/ExistingUserScreen/useExistingUser';
import {backUpNow} from '../../src/pro/autoBackup';
import {renderHookInApp} from '../harness/render';
import {resetDialogs} from '../harness/mocks/dialogs';
import {fromRoot} from '../harness/paths';
import {seedCategory} from '../harness/seedCategory';
import {backupText, dataOf, restorable, seedRichRecord, type RichRecord} from './richRecord';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('../../src/ui/context/DialogContext', () => require('../harness/mocks/dialogs').dialogContextMock());
jest.mock('../../src/platform/storagePermission', () => ({requestStoragePermission: async () => true}));
const mockWritten: string[] = [];
const mockDecrypt = jest.fn<Promise<string>, [string, string]>();
jest.mock('../../src/native/specs/NativeBackup', () => ({
  __esModule: true,
  default: {
    write: async (json: string) => {
      mockWritten.push(json);
      return JSON.stringify({fileName: 'zero-backup-2026-11-22.zbak', bytes: json.length});
    },
    decrypt: (base64: string, passphrase: string) => mockDecrypt(base64, passphrase),
    holdBackground: async () => 0,
    releaseBackground: async () => undefined,
  },
}));

jest.setTimeout(60_000);

/** Every figure a restore must keep, read through the services the screens use. */
type AccountIds = Pick<RichRecord, 'cash' | 'bank' | 'card' | 'fund' | 'oldWallet'>;

const figures = async (userId: string, seed: AccountIds) => {
  const [user] = await getAllUsers();
  const balances: Record<string, number> = {};
  for (const [name, id] of Object.entries({
    cash: seed.cash,
    bank: seed.bank,
    card: seed.card,
    fund: seed.fund,
    oldWallet: seed.oldWallet,
  })) {
    balances[name] = (await getAccountBalance(userId, id, '2026-11-21')).balance;
  }
  const worth = await getNetWorth(userId, '2026-11-21');
  const october = await articulate(userId, '2026-10-01', '2026-10-31');
  const septemberSummary = await getMonthSummary(userId, periodFor('2026-09', 25));
  const rules = (await getRules(userId))
    .map(rule => `${rule.title}:${rule.amount ?? 'varies'}:${rule.nextIndex}`)
    .sort();
  return {
    monthStartDay: user?.monthStartDay,
    worth: worth.total,
    lines: worth.lines,
    accounts: worth.accounts
      .map(a => `${a.name}|${a.type}|${a.kind}|${a.active}|${a.isDefault}|${a.balance}|${a.anchorDate}`)
      .sort(),
    october,
    septemberSummary,
    rules,
    balances,
  };
};

/** The same account ids after a restore, found by name (ids are made anew). */
const idsByName = async (userId: string): Promise<AccountIds> => {
  const accounts = (await getNetWorth(userId, '2026-11-21')).accounts;
  const id = (name: string): string => accounts.find(a => a.name === name)?.accountId ?? `missing ${name}`;
  return {cash: id('Cash'), bank: id('HDFC'), card: id('Amex'), fund: id('Index fund'), oldWallet: id('Old wallet')};
};

const restoreText = async (text: string): Promise<string> => {
  const {userId} = await importAllData(restorable(JSON.parse(text))); // a backup this suite wrote
  return userId;
};

describe('BAK round trip: export → wipe → restore on a rich record', () => {
  it('BAK-RT1 the data part of a backup of the restore is byte-identical to the first', async () => {
    await seedRichRecord();
    const first = await backupText();
    await deleteAllData();
    expect((await countAllRecords()).total).toBe(0);
    await restoreText(first);
    const second = await backupText();
    expect(dataOf(second)).toBe(dataOf(first));
  });

  it('BAK-RT2 every table is present in the file with the rows the record made', async () => {
    await seedRichRecord();
    const data = restorable(JSON.parse(await backupText())); // this suite's export
    expect(data.users[0].monthStartDay).toBe(25);
    expect(data.accounts.map(a => a.name).sort()).toEqual(['Amex', 'Cash', 'HDFC', 'Index fund', 'Old wallet']);
    expect(data.accounts.find(a => a.name === 'Old wallet')?.accountStatus).toBe(false);
    expect(data.accounts.find(a => a.name === 'Index fund')?.kind).toBe('Funds');
    expect(data.debtors.map(d => `${d.title}:${d.type ?? ''}`).sort()).toEqual(['Amit:Family', 'Priya:Friends']);
    // Every debt names its account; one written with none chosen names the default (H1).
    expect(data.debts.map(d => d.account ?? '-').sort()).toEqual(['Cash', 'Cash', 'HDFC']);
    const groceries = data.expenses.find(e => e.title === 'Groceries');
    expect(groceries?.refunds?.[0]?.account).toBe('Amex');
    expect(data.transfers.length).toBe(4); // two by hand, two the SIP rule made
    expect(data.checkpoints.map(c => c.kind).sort()).toEqual(['adjustment', 'revaluation']);
    expect(data.recurring.length).toBe(4);
    expect(data.expenses.filter(e => e.recurring !== undefined).length).toBe(2); // Rent, Sept and Oct
    expect(data.incomes.filter(i => i.recurring !== undefined).length).toBe(2);
    expect(data.transfers.filter(t => t.recurring !== undefined).length).toBe(2);
    expect(data.budgets.length).toBe(3);
  });

  it('BAK-RT3 every figure is the same after the restore (balances, net worth, articulation, month, rules)', async () => {
    const seed = await seedRichRecord();
    const before = await figures(seed.userId, seed);
    const text = await backupText();
    const userId = await restoreText(text);
    const after = await figures(userId, await idsByName(userId));
    expect(after).toEqual(before);
    expect(after.october.holds).toBe(true);
  });

  it('BAK-RT4 rows a rule made point at the restored rule, so editing the rule still finds them', async () => {
    await seedRichRecord();
    const userId = await restoreText(await backupText());
    const rules = await getRules(userId);
    const ruleIds = new Set(rules.map(r => r.id));
    for (const table of ['expenses', 'incomes', 'transfers'] as const) {
      // unsafeFetchRaw is typed any[]; recurring_id is a column of all three (v6Tables.ts)
      const rows = (await database.get(table).query().unsafeFetchRaw()) as Array<{recurring_id: string | null}>;
      const linked = rows.filter(r => r.recurring_id !== null);
      expect(linked.length).toBe(2);
      expect(linked.every(r => ruleIds.has(r.recurring_id ?? ''))).toBe(true);
    }
  });

  it('BAK-RT5 a restore over existing data replaces it (no row of the old user is left)', async () => {
    await seedRichRecord();
    const text = await backupText();
    const counts = await countAllRecords();
    await restoreText(text);
    await restoreText(text);
    expect(await countAllRecords()).toEqual(counts);
  });

  it('BAK-1 an archived category and an active one of the same name both survive a round trip', async () => {
    const seed = await seedRichRecord();
    // "Snacks" is added, never used, removed (archived); later a new "Snacks" is made and used.
    const old = await createCategory('Snacks', seed.userId, 'cookie', '#123456', 'expense');
    await softDeleteCategoryById(old);
    // 3.0 refuses a new category under an archived one's name (launch item A-05), but data made
    // before 3.0 can hold such a pair, so the active twin is written as a row, as old data has it.
    const fresh = 'snacks-active';
    await seedCategory(database, fresh, {userId: seed.userId, name: 'Snacks'});
    await createExpense(seed.userId, 'Chips', 40, '', fresh, '2026-10-05T10:00:00');
    const first = await backupText();
    await restoreText(first);
    expect(dataOf(await backupText())).toBe(dataOf(first));
  });
});

describe('BAK older files restore', () => {
  const legacyDir = path.join(__dirname, '..', 'contract', 'fixtures', 'legacy');
  const legacy = fs.readdirSync(legacyDir).filter(f => f.endsWith('.json'));
  const currencySet = fs
    .readdirSync(fromRoot('__tests__', 'fixtures', 'currency-backups'))
    .filter(f => f.endsWith('.json'));

  it.each(legacy)('BAK-OLD %s restores, and its backup is a fixed point', async file => {
    const raw: unknown = JSON.parse(fs.readFileSync(path.join(legacyDir, file), 'utf8'));
    await importAllData(restorable(raw));
    const first = await backupText();
    await restoreText(first);
    expect(dataOf(await backupText())).toBe(dataOf(first));
  });

  it.each(currencySet)('BAK-CUR %s restores with its currency and every expense total', async file => {
    // Cast: the fixture files are backups this test wrote; a wrong shape fails the assertions below.
    const raw = JSON.parse(fs.readFileSync(fromRoot('__tests__', 'fixtures', 'currency-backups', file), 'utf8')) as {
      data: {currencies: Array<{code: string}>; expenses: Array<{amount: number}>};
    }; // a committed fixture of the backup format
    const {userId} = await importAllData(restorable(raw));
    expect((await getCurrencyByUserId(userId))?.code).toBe(raw.data.currencies[0]?.code);
    // unsafeFetchRaw is typed any[]; amount is a column of expenses
    const rows = (await database.get('expenses').query().unsafeFetchRaw()) as Array<{amount: number}>;
    expect(rows.length).toBe(raw.data.expenses.length);
    const units = (list: Array<{amount: number}>) => list.reduce((s, r) => s + Math.round(r.amount * 1000), 0);
    expect(units(rows)).toBe(units(raw.data.expenses));
  });
});

describe('BAK wrong, corrupt and too-new files (onboarding restore)', () => {
  const pickFile = (name: string, size = 1000) =>
    jest
      .mocked(pick)
      .mockResolvedValue([{uri: `file:///b/${name}`, name, size, error: null}] as unknown as Awaited<
        ReturnType<typeof pick>
      >); // only the fields the hook reads
  const fileHolds = (text: string) =>
    jest
      .mocked(RNFS.readFile)
      .mockImplementation(async (_p: string, encoding?: string) =>
        encoding === 'base64' ? Buffer.from(text, 'utf8').toString('base64') : text,
      );
  const expenses = () => database.get('expenses').query().fetchCount();

  beforeEach(async () => {
    resetDialogs();
    await seedRichRecord();
  });

  const tryRestore = async (text: string, name = 'backup.json') => {
    pickFile(name);
    fileHolds(text);
    const before = await expenses();
    const {result} = await renderHookInApp(() => useExistingUser());
    await act(() => result.current.importData());
    return {message: result.current.uploadMessage, untouched: (await expenses()) === before, result};
  };

  it('BAK-BAD1 text that is not JSON says so and touches nothing', async () => {
    const out = await tryRestore('{"key": "zero', 'half.json');
    expect(out.message).toBe('existingUser.invalidJson');
    expect(out.untouched).toBe(true);
  });

  it('BAK-BAD2 JSON that is not a backup says so and touches nothing', async () => {
    const out = await tryRestore(JSON.stringify({hello: 'world'}));
    expect(out.message).toBe('existingUser.invalidExport');
    expect(out.untouched).toBe(true);
  });

  it('BAK-BAD3 a backup with a foreign key is refused', async () => {
    const text = await backupText();
    const envelope = JSON.parse(text) as {key: string}; // this suite's export
    const out = await tryRestore(JSON.stringify({...envelope, key: 'not-a-zero-key'}));
    expect(out.message).toBe('existingUser.invalidKey');
    expect(out.untouched).toBe(true);
  });

  it('BAK-BAD4 a backup from a newer zero is refused as newer', async () => {
    const envelope = JSON.parse(await backupText()) as {version: number}; // this suite's export
    expect(isEnvelopeTooNew(CURRENT_EXPORT_VERSION + 1)).toBe(true);
    const out = await tryRestore(JSON.stringify({...envelope, version: CURRENT_EXPORT_VERSION + 1}));
    expect(out.message).toBe('existingUser.newerVersion');
    expect(out.untouched).toBe(true);
  });

  it('BAK-BAD5 a negative amount, a date off the calendar and a same-account transfer', async () => {
    const data = restorable(JSON.parse(await backupText())); // this suite's export
    const envelope = (patch: object) =>
      JSON.stringify({key: generateUniqueKey(), version: 6, data: {...data, ...patch}});
    const [e0] = data.expenses;
    expect(e0).toBeDefined();
    expect((await tryRestore(envelope({expenses: [{...e0, amount: -5}]}))).message).toBe('existingUser.invalidExport');
    const [t0] = data.transfers;
    expect((await tryRestore(envelope({transfers: [{...t0, date: '2026-02-31'}]}))).message).toBe(
      'existingUser.invalidExport',
    );
    // One transfer from HDFC to HDFC: restored without it, and the screen says so.
    const out = await tryRestore(envelope({transfers: [{...t0, recurring: undefined, toAccount: t0?.fromAccount}]}));
    expect(out.message).toBe('existingUser.allDataSynced');
    expect(out.result.current.syncStats.rejectedTransfers).toBe(1);
  });

  it('BAK-BAD6 a file over the size limit is refused before it is read', async () => {
    const read = jest.fn(async () => '');
    const out = await loadBackupFile({uri: 'file:///b/movie.mp4', name: 'movie.mp4', size: 26 * 1024 * 1024}, read);
    expect(out).toEqual({ok: false, reason: 'tooLarge', sizeBytes: 26 * 1024 * 1024});
    expect(read).not.toHaveBeenCalled();
  });

  it('BAK-SUM1 a rich restore completes and its counts match the file', async () => {
    const text = await backupText();
    const out = await tryRestore(text);
    expect(out.message).toBe('existingUser.allDataSynced');
    const stats = out.result.current.syncStats;
    const data = restorable(JSON.parse(text)); // this suite's export
    expect(stats.expenses).toBe(data.expenses.length);
    expect(stats.incomes).toBe(data.incomes.length);
    expect(stats.debts).toBe(data.debts.length);
  });

  it('BAK-2 the restore summary names accounts, transfers, checkpoints and repeating rules', async () => {
    const out = await tryRestore(await backupText());
    const named = Object.keys(out.result.current.syncStats);
    expect(named).toEqual(expect.arrayContaining(['accounts', 'transfers', 'checkpoints', 'recurringRules']));
    expect(Object.keys(out.result.current.syncStatus)).toEqual(
      expect.arrayContaining(['accounts', 'transfers', 'checkpoints', 'recurring']),
    );
  });

  it('BAK-3 a repeating rule left out of a restore is said, not dropped silently', async () => {
    const data = restorable(JSON.parse(await backupText())); // this suite's export
    const sip = data.recurring.find(r => r.target === 'transfer');
    expect(sip).toBeDefined();
    // The same ref twice: the planner keeps the first and counts the other in rejectedRules.
    const text = JSON.stringify({
      key: generateUniqueKey(),
      version: 6,
      data: {...data, recurring: [...data.recurring, sip]},
    });
    const out = await tryRestore(text);
    expect(out.message).toBe('existingUser.allDataSynced');
    expect(out.result.current.syncStats).toEqual(expect.objectContaining({rejectedRules: 1}));
  });
});

describe('BAK the encrypted backup (.zbak) carries the same backup', () => {
  it('BAK-ZBAK1 what the automatic backup hands the vault restores to the same data through the passphrase step', async () => {
    resetDialogs();
    await seedRichRecord();
    const expected = dataOf(await backupText());
    mockWritten.length = 0;
    expect(await backUpNow()).toBe('written');
    expect(mockWritten.length).toBe(1);
    const sealed = mockWritten[0] ?? '';
    expect(dataOf(sealed)).toBe(expected);

    await deleteAllData();
    jest
      .mocked(pick)
      .mockResolvedValue([
        {uri: 'file:///b/zero-backup-2026-11-22.zbak', name: 'zero-backup-2026-11-22.zbak', size: 4096, error: null},
      ] as unknown as Awaited<ReturnType<typeof pick>>); // only the fields the hook reads
    jest.mocked(RNFS.readFile).mockImplementation(async (_p: string, encoding?: string) => {
      if (encoding !== 'base64') {
        throw new Error('Invalid continuation byte');
      }
      return 'WkVST0JBSwEB'; // "ZEROBAK" and two bytes
    });
    mockDecrypt.mockReset().mockImplementation(async (_b, pass) => {
      if (pass !== 'correct horse') {
        throw Object.assign(new Error('tag'), {code: 'wrongPassphrase'});
      }
      return sealed;
    });
    const {result} = await renderHookInApp(() => useExistingUser());
    await act(() => result.current.importData());
    expect(result.current.needsPassphrase).toBe(true);
    await act(() => result.current.unlock('correct horse'));
    expect(result.current.isSyncComplete).toBe(true);
    expect(dataOf(await backupText())).toBe(expected);
  });
});

describe('BAK CSV export', () => {
  it('BAK-CSV1 columns, Type and Account values, quoting and totals on the rich record', async () => {
    await seedRichRecord();
    const data = restorable(JSON.parse(await backupText())); // this suite's export
    const csv = entriesToCsv(data, {accounts: true, incomeCategories: true}); // a Pro user's file: the rich record has accounts
    expect(csv.startsWith('﻿')).toBe(true);
    const lines = csv.slice(1).split('\r\n').filter(Boolean);
    expect(lines[0]).toBe('Date,Title,Description,Category,Amount,Type,Account');
    const rows = lines.slice(1);
    const refunds = data.expenses.reduce((n, e) => n + (e.refunds?.length ?? 0), 0);
    expect(rows.length).toBe(data.expenses.length + refunds + data.incomes.length);
    expect(rows).toContain('2026-09-12,Groceries,returned,Food,200,refund,Amex');
    expect(rows).toContain('2026-09-10,Groceries,weekly,Food,1200,expense,HDFC');
    expect(rows).toContain('2026-10-04,Petrol,,Fuel,50,refund,Cash');
    expect(rows).toContain('2026-10-20,"Dinner, ""party""","a, b",Food,999.99,expense,Amex');
    expect(rows).toContain('2026-09-28,Sept pay,,Salary,80000,income,HDFC');
    expect(rows).toContain('2026-10-02,Income,,Income,500,income,Cash');
    // Sorted by day, oldest first.
    const days = rows.map(r => r.slice(0, 10));
    expect([...days].sort()).toEqual(days);
    // Every Type is one of the three.
    expect(new Set(rows.map(r => r.split(',').at(-2)))).toEqual(new Set(['expense', 'refund', 'income']));
  });

  it('BAK-CSV2 one account only: no Account column', () => {
    const csv = entriesToCsv({
      expenses: [{title: 'Tea', amount: 10, category: {name: 'Food'}, date: '2026-10-01T08:00:00'}],
      incomes: [],
      accounts: [],
    });
    expect(csv.slice(1).split('\r\n')[0]).toBe('Date,Title,Description,Category,Amount,Type');
  });
});

describe('SET delete all data and currency change', () => {
  it('SET-DEL1 delete all data leaves no row in any table', async () => {
    await seedRichRecord();
    expect((await countAllRecords()).total).toBeGreaterThan(0);
    await deleteAllData();
    const counts = await countAllRecords();
    expect(counts.total).toBe(0);
    expect(Object.values(counts.byTable).every(n => n === 0)).toBe(true);
    expect(Object.keys(counts.byTable).length).toBe(13);
    expect(await getAllUsers()).toEqual([]);
  });

  it('SET-CUR1 changing the currency relabels and changes no figure', async () => {
    const seed = await seedRichRecord();
    const before = await figures(seed.userId, seed);
    const csvBefore = entriesToCsv(restorable(JSON.parse(await backupText()))); // this suite's export
    const currency = await getCurrencyByUserId(seed.userId);
    await updateCurrencyById(currency?.id ?? '', {code: 'USD', symbol: '$', name: 'US Dollar'});
    expect(await figures(seed.userId, seed)).toEqual(before);
    const data = restorable(JSON.parse(await backupText())); // this suite's export
    expect(data.currencies).toEqual([{code: 'USD', symbol: '$', name: 'US Dollar'}]);
    expect(new Set(data.accounts.map(a => a.currency))).toEqual(new Set(['USD']));
    expect(entriesToCsv(data)).toBe(csvBefore);
  });
});
