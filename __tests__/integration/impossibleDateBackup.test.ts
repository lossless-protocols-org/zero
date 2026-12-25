/**
 * B138 / IMP-058 (audit 2026-12-24): an expense or debt dated 31 February passes the backup check
 * (only v6's own rows must be real days). That is kept on purpose: 2.8 restored such a file (its
 * frozen validator, __tests__/contract/frozen/v2.8.0/validate.ts, has the same date rule), so a 2.8
 * user can hold the row, and the same check gates the export and "Delete all data". What must hold
 * is that the row is not lost: it restores, sits in exactly one month, and exports again.
 *
 * validate → upgrade → importAllData → month queries → export, on the LokiJS database. How the
 * date is drawn (Hermes parses dates its own way) is for the device run.
 */
import {validateExportEnvelope} from '../../src/data/backup/export/validate';
import {validateExportEnvelope as validate28} from '../contract/frozen/v2.8.0/validate';
import {upgradeExportData} from '../../src/data/backup/export/upgrader';
import {buildBackupJson} from '../../src/data/backup/export/exportFiles';
import {importAllData} from '../../src/data/services/importService';
import {getAllData} from '../../src/data/services/getService';
import {getAllExpensesByMonth} from '../../src/data/services/expenseService';
import {periodFor} from '../../src/domain/period';
import * as services from '../harness/services';

const FILE = {
  key: 'zeroAAAAAAAAAAAAAAA5',
  version: 4,
  data: {
    users: [{username: 'Eli', email: ''}],
    currencies: [{code: 'INR', symbol: '₹', name: 'Indian Rupee'}],
    categories: [{name: 'Food', categoryStatus: true, icon: 'pizza', color: '#111111'}],
    expenses: [{title: 'Lunch', amount: 250, description: '', category: {name: 'Food'}, date: '2026-02-31T13:00:00'}],
    debtors: [{title: 'Rohit', icon: 'user', color: '#222222', debtorStatus: true, type: 'Person'}],
    debts: [{amount: 100, description: 'cab', debtor: {title: 'Rohit'}, date: '2026-02-30T09:00:00', type: 'Lend'}],
    budgets: [],
  },
};

it('2.8 restored this file, so 3.0 must: the date rule is the same in both', () => {
  expect(validate28(FILE).success).toBe(true);
  expect(validateExportEnvelope(FILE).success).toBe(true);
});

it('the entry is not lost: it sits in February only, and the data still exports', async () => {
  await services.deleteAllData();
  const validation = validateExportEnvelope(FILE);
  if (!validation.success || !validation.data) {
    throw new Error(`should be valid: ${validation.error}`);
  }
  const {userId, stats} = await importAllData(upgradeExportData(validation.data));
  expect(stats).toMatchObject({expenses: 1, debts: 1});

  const titlesIn = async (month: string) => (await getAllExpensesByMonth(userId, periodFor(month))).map(e => e.title);
  expect(await titlesIn('2026-02')).toEqual(['Lunch']);
  expect(await titlesIn('2026-03')).toEqual([]);
  expect(await titlesIn('2026-01')).toEqual([]);

  // The same check gates the export: a stricter one would leave this user unable to back up or delete.
  const built = await buildBackupJson(getAllData);
  expect(built.ok).toBe(true);
  expect(built.ok && built.json).toContain('2026-02-31T13:00:00');
});
