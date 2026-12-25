/**
 * E-08 (device pass 2026-12-13): every date zero shows is Gregorian, as its
 * months, budgets and reports are. One place formats dates for display,
 * src/platform/dateFormat.ts, and it puts the calendar in the locale tag
 * (withGregorianCalendar), which Hermes on iOS honours where it drops the
 * `calendar` option. A date formatted anywhere else would take the phone's
 * calendar (Hijri on a phone set to Saudi Arabia, Persian in Iran, Buddhist
 * years in Thailand), so nothing else may.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });

const DATE_FORMATTING = /\bDateTimeFormat\b|toLocaleDateString|toLocaleTimeString/;
/** A number's own toLocaleString (an amount) is fine; a Date's would take the phone's calendar. */
const TO_LOCALE_STRING = /\.toLocaleString\(/;

const sources = [...walk(fromRoot('src')), fromRoot('App.tsx')].filter(file => fs.existsSync(file));
const rel = (file: string): string => path.relative(fromRoot(), file);

it('only src/platform/dateFormat.ts formats a date with Intl', () => {
  const offenders = sources
    .filter(file => rel(file) !== path.join('src', 'platform', 'dateFormat.ts'))
    .filter(file => DATE_FORMATTING.test(fs.readFileSync(file, 'utf8')))
    .map(rel);
  expect(offenders).toEqual([]);
});

it('toLocaleString is used only for amounts (src/platform/numberFormat.ts)', () => {
  const offenders = sources
    .filter(file => rel(file) !== path.join('src', 'platform', 'numberFormat.ts'))
    .filter(file => TO_LOCALE_STRING.test(fs.readFileSync(file, 'utf8')))
    .map(rel);
  expect(offenders).toEqual([]);
});

it('dateFormat.ts builds its formatters from the Gregorian tag first', () => {
  const source = fs.readFileSync(fromRoot('src/platform/dateFormat.ts'), 'utf8');
  const made = [...source.matchAll(/new Intl\.DateTimeFormat\(([^,]+),/g)].map(match => match[1]);
  // The first two are the formatter itself; the last two are fallbacks for an engine that rejects the tag.
  expect(made.slice(0, 2)).toEqual(['gregorian', 'gregorian']);
  expect(source).toContain('const gregorian = withGregorianCalendar(locale);');
});
