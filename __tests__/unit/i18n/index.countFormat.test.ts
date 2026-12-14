/**
 * N-77: about 90 strings print `{{count}}`. A count of 12000 read "12000
 * entries" while every amount next to it was grouped. One rule in src/i18n
 * formats every `count` with the app's number formatter (the format locale,
 * so it follows the user's region), and touches nothing else.
 */
import fs from 'node:fs';
import {i18n, applyLocaleOverride} from '../../../src/i18n';
import {fromRoot} from '../../harness/paths';

afterEach(() => {
  applyLocaleOverride(null);
});

it('groups a count with the number format of the region', () => {
  expect(i18n.t('existingUser.recoveredEntries', {count: 12000})).toBe(
    '12,000 missing categories/debtors were recreated from your transactions.',
  );
});

it('still picks the plural form from the number, not the formatted text', () => {
  expect(i18n.t('existingUser.recoveredEntries', {count: 1})).toBe(
    '1 missing category or debtor was recreated from your transactions.',
  );
  expect(i18n.t('existingUser.recoveredEntries', {count: 1234567})).toContain('1,234,567 missing categories');
});

it("follows the user's chosen locale", async () => {
  applyLocaleOverride('de-DE');
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  expect(i18n.t('existingUser.recoveredEntries', {count: 12000, lng: 'en'})).toContain('12.000 missing');
});

it('leaves every other value as it was given, numbers included', () => {
  // A name that is a number stays as typed; only `count` is grouped.
  expect(i18n.t('categories.mergeConfirm', {count: 2500, from: 10000, into: 2026})).toBe(
    'Move 2,500 entries and plans from 10000 to 2026 and remove 10000? A merge cannot be undone.',
  );
});

it('no string asks for a named format: the count rule replaces the built-in formatter', () => {
  // A `{{value, number}}` would be printed unformatted, because src/i18n replaces i18next's built-in formatter.
  const text = fs.readFileSync(fromRoot('src', 'i18n', 'locales', 'en.json'), 'utf8');
  expect(text.match(/\{\{[^}]*,[^}]*\}\}/g) ?? []).toEqual([]);
});
