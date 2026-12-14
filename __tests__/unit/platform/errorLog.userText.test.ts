/**
 * E-09: the report a user shares says "No transactions, categories, names
 * or amounts". Paths were scrubbed; quoted text and figures in a thrown
 * message were kept as thrown, so a library error that quoted an entry
 * would have made that sentence false. Quoted text and figures (four
 * digits or more, or with a group or decimal mark) are replaced in the
 * message and in the message's copy at the top of the stack. Stack frames
 * keep their numbers: they are code locations.
 */
import {StorageService} from '../../../src/platform/storage';
import {appendErrorLog, formatErrorReport, getErrorLog} from '../../../src/platform/errorLog';

const KEY = 'error_log';
const META = {appVersion: '3.0.0', os: 'Android', osVersion: '15'};
const PROMISE = 'No transactions, categories, names or amounts.';

beforeEach(() => StorageService.removeItemSync(KEY));

const reportOf = (error: unknown): string => {
  appendErrorLog(error);
  return formatErrorReport(getErrorLog(), META);
};

it('E-09 a thrown message with an entry title and an amount: neither is in the report, and the promise is', () => {
  const error = new Error('Could not save "Rent" 12,000');
  error.stack = 'Error: Could not save "Rent" 12,000\n    at save (index.android.bundle:1:234567)\n    at run@1:998877';
  const report = reportOf(error);
  expect(report).toContain(PROMISE);
  expect(report).not.toContain('Rent');
  expect(report).not.toContain('12,000');
  expect(report).toContain('Could not save "<text>" <number>');
  // The code locations are whole.
  expect(report).toContain('at save (index.android.bundle:1:234567)');
  expect(report).toContain('at run@1:998877');
});

it.each([
  ["no such row 'Asha Rao' in debtors", 'Asha Rao'],
  ['title ‘Dinner with Maa’ too long', 'Dinner with Maa'],
  ['bad value `Groceries` for name', 'Groceries'],
  ['amount 1234.5 out of range', '1234.5'],
  ['amount 45000 out of range', '45000'],
  ['amount ١٢٬٣٤٥٫٥٠ out of range', '١٢٬٣٤٥٫٥٠'],
  [{title: 'Rent', amount: 12000}, 'Rent'],
  [{title: 'Rent', amount: 12000}, '12000'],
])('E-09 %j: the user text is not in the report', (thrown, secret) => {
  expect(reportOf(typeof thrown === 'string' ? new Error(thrown) : thrown)).not.toContain(secret);
});

it('E-09 keeps what a reader needs: words, apostrophes, small numbers, and a scrubbed path as <path>', () => {
  const report = reportOf(
    new Error("Database version 7 is newer than this app supports (6); couldn't open '/storage/emulated/0/x.json'"),
  );
  expect(report).toContain("Database version 7 is newer than this app supports (6); couldn't open '<path>'");
});

it('E-09 an entry stored by an older build is scrubbed when it is read', () => {
  StorageService.setItemSync(
    KEY,
    JSON.stringify([
      {timestamp: '2026-12-01T00:00:00.000Z', message: 'Could not save "Rent" 12,000', stack: '', fatal: false},
    ]),
  );
  expect(getErrorLog()[0]?.message).toBe('Could not save "<text>" <number>');
});

it('E-09 scrubbing twice changes nothing', () => {
  appendErrorLog(new Error('Could not save "Rent" 12,000'));
  const once = getErrorLog()[0]?.message;
  StorageService.setItemSync(KEY, JSON.stringify(getErrorLog()));
  expect(getErrorLog()[0]?.message).toBe(once);
});
