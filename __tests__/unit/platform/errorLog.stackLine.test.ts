/**
 * Review of Wave 2, finding 3 (E-09): only real stack frames keep their text. A stack line
 * that merely holds "@" (the message again, an email address, "dinner @ taj") is scrubbed.
 */
import {StorageService} from '../../../src/platform/storage';
import {appendErrorLog, formatErrorReport, getErrorLog} from '../../../src/platform/errorLog';

const META = {appVersion: '3.0.0', os: 'iOS', osVersion: '19'};

beforeEach(() => StorageService.removeItemSync('error_log'));

const reportOf = (message: string, stack: string): string => {
  const error = new Error(message);
  error.stack = stack;
  appendErrorLog(error);
  return formatErrorReport(getErrorLog(), META);
};

it('the first stack line with quoted user text and "@" is scrubbed', () => {
  const message = 'Invalid value "dinner @ taj 4500"';
  const report = reportOf(message, `Error: ${message}\n    at save (index.android.bundle:1:234567)`);
  expect(report).not.toContain('dinner');
  expect(report).not.toContain('4500');
  expect(report).toContain('at save (index.android.bundle:1:234567)');
});

it('a later line that is not a frame is scrubbed too, with or without "@"', () => {
  const report = reportOf(
    'failed',
    'Error: failed\ncaused by "asha@example.com" owing 12,000\n    at run (main.jsbundle:1:5)',
  );
  expect(report).not.toContain('asha');
  expect(report).not.toContain('12,000');
});

it.each([
  '    at save (index.android.bundle:1:234567)',
  '    at anonymous (address at index.android.bundle:1:998877)',
  'save@main.jsbundle:1:234567',
  '@main.jsbundle:1:234567',
  'save@[native code]',
  '    at run@1:998877',
])('the frame %s keeps its numbers', frame => {
  expect(reportOf('failed', `Error: failed\n${frame}`)).toContain(frame.trim());
});
