/**
 * Android copies nothing of zero by itself (audit 2026-11-29 §7a).
 * `allowBackup="false"` stops cloud backup, but from Android 12 a
 * device-to-device transfer ignores it and reads `dataExtractionRules`
 * instead. With no rules, a transfer carried the whole database and MMKV.
 * Pinned on the files: neither jest nor Robolectric runs a transfer.
 */
import fs from 'node:fs';
import {fromRoot} from '../harness/paths';

const manifest = fs.readFileSync(fromRoot('android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
const xml = (name: string): string => fromRoot('android', 'app', 'src', 'main', 'res', 'xml', name);
const rulesPath = xml('data_extraction_rules.xml');

/** Every domain the rules can name (developer.android.com, "Back up user data with Auto Backup"). */
const DOMAINS = [
  'root',
  'file',
  'database',
  'sharedpref',
  'external',
  'device_root',
  'device_file',
  'device_database',
  'device_sharedpref',
];

const section = (rules: string, name: string): string =>
  new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(rules)?.[1] ?? '';

it('the app names its extraction rules and still turns cloud backup off', () => {
  expect(manifest).toMatch(/android:allowBackup="false"/);
  expect(manifest).toMatch(/android:dataExtractionRules="@xml\/data_extraction_rules"/);
  // Android 11 and lower read this one instead (allowBackup="false" already stops them).
  expect(manifest).toMatch(/android:fullBackupContent="@xml\/backup_rules"/);
});

it('the rules exclude every domain from both a cloud backup and a device transfer, and include nothing', () => {
  expect(fs.existsSync(rulesPath)).toBe(true);
  const rules = fs.readFileSync(rulesPath, 'utf8');
  expect(rules).not.toMatch(/<include\b/);
  for (const name of ['cloud-backup', 'device-transfer']) {
    const body = section(rules, name);
    const excluded = [...body.matchAll(/<exclude domain="([a-z_]+)" path="\." \/>/g)].map(match => match[1]);
    expect(excluded.sort()).toEqual([...DOMAINS].sort());
  }
  const older = fs.readFileSync(xml('backup_rules.xml'), 'utf8');
  expect(older).not.toMatch(/<include\b/);
  expect([...older.matchAll(/<exclude domain="([a-z_]+)" path="\." \/>/g)].map(match => match[1]).sort()).toEqual(
    [...DOMAINS].sort(),
  );
});
