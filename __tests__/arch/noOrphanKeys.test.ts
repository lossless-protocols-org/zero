/**
 * Every key in en.json has a user (design audit 2026-12, Phase 7 exit: "no
 * orphan keys"). A key nobody reads is copy nobody reviews: it drifts from the
 * glossary (D-J), keeps words zero dropped (D-K), and is sent to translators.
 *
 * A key is used when its dotted path is written as a whole string literal
 * ('a.b', "a.b" or `a.b`) in src/, App.tsx or a script that reads en.json.
 * Plural forms (`_one`, `_other`, …) count as their base key. Keys built at
 * run time are kept by family:
 * - a template literal that starts with a key prefix (`trends.range${key}`)
 *   keeps every key under that prefix, found in the code, not listed here;
 * - DYNAMIC_FAMILIES lists the families read by a short name elsewhere.
 */
import fs from 'node:fs';
import path from 'node:path';
import en from '../../src/i18n/locales/en.json';
import {fromRoot} from '../harness/paths';

/** Families read by name outside a dotted literal, with where. */
const DYNAMIC_FAMILIES: readonly string[] = [
  // scripts/widget-assets.mjs maps `widget.<key>` to Android resources by the bare key (its KEYS table).
  'widget.',
];

const PLURAL = /_(zero|one|two|few|many|other)$/;

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const keysOf = (node: unknown, prefix = ''): string[] =>
  node && typeof node === 'object'
    ? Object.entries(node).flatMap(([key, value]) =>
        typeof value === 'string' ? [`${prefix}${key}`] : keysOf(value, `${prefix}${key}.`),
      )
    : [];

const localeDir = fromRoot('src/i18n/locales');
const sources = [
  ...walk(fromRoot('src')).filter(file => /\.tsx?$/.test(file) && !file.startsWith(localeDir)),
  fromRoot('App.tsx'),
  fromRoot('scripts/widget-assets.mjs'),
];
const code = sources.map(file => fs.readFileSync(file, 'utf8')).join('\n');

/** Literal dotted strings in the code: 'a.b', "a.b", `a.b`. */
const literals = new Set([...code.matchAll(/(['"`])([A-Za-z][\w]*(?:\.[\w]+)+)\1/g)].map(match => match[2]));
/** Template prefixes: `trends.range${…}`. */
const prefixes = [...code.matchAll(/`([A-Za-z][\w]*\.[\w.]*)\$\{/g)].flatMap(match => (match[1] ? [match[1]] : []));

const used = (key: string): boolean => {
  const base = key.replace(PLURAL, '');
  return (
    literals.has(base) ||
    literals.has(key) ||
    prefixes.some(prefix => base.startsWith(prefix)) ||
    DYNAMIC_FAMILIES.some(family => base.startsWith(family))
  );
};

it('every key in en.json is read somewhere (no orphans)', () => {
  expect(keysOf(en).filter(key => !used(key))).toEqual([]);
});

it('the check sees the catalogue and the code (it is not vacuous)', () => {
  expect(keysOf(en).length).toBeGreaterThan(1000);
  expect(literals.has('home.meterLeft')).toBe(true);
  expect(prefixes).toContain('trends.range');
});
