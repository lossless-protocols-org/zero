/**
 * Launch item D-01: the upgrade sheet lists only `SHIPPED_PRO_FEATURES`, so a
 * feature id in that list with no screen behind it sells something the build
 * does not have (search, filters and tags are out of 3.0: launch decision 1).
 * A feature is "built" when some code under src asks for it by name, through
 * `useProFeature('<id>')` or `<ProSlot feature="<id>">`: that is the only way
 * a screen shows Pro to a Pro user and hides it from everyone else.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fromRoot} from '../harness/paths';
import {PRO_FEATURES, SHIPPED_PRO_FEATURES} from '../../src/pro/features';

const SRC = fromRoot('src');
/** The list itself names every id; it is not a screen. */
const LIST_FILE = path.join(SRC, 'pro', 'features.ts');

const sourceFiles = (dir: string): string[] =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(full);
    }
    return /\.tsx?$/.test(entry.name) && full !== LIST_FILE ? [full] : [];
  });

/** Every feature id some code under src asks for by name. */
const askedFor = (): ReadonlySet<string> => {
  const ids = new Set<string>();
  const pattern = /useProFeature\(\s*['"]([A-Za-z]+)['"]\s*\)|<ProSlot\s+feature=\{?\s*['"]([A-Za-z]+)['"]/g;
  for (const file of sourceFiles(SRC)) {
    // Comments do not count: a doc comment quoting `<ProSlot feature="x">` is not a gate.
    const code = fs
      .readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    for (const match of code.matchAll(pattern)) {
      ids.add(match[1] ?? match[2] ?? '');
    }
  }
  return ids;
};

/** The shipped ids no code asks for: each is a line on the sheet with nothing behind it. */
const withoutScreen = (shipped: readonly string[]): string[] => {
  const asked = askedFor();
  return shipped.filter(id => !asked.has(id));
};

it('every feature the upgrade sheet may list has a screen that asks for it', () => {
  expect(withoutScreen(SHIPPED_PRO_FEATURES)).toEqual([]);
});

it('would fail if search, filters or tags were listed while nothing is built for them', () => {
  // The guard above is only worth something if it can go red: search is a known id with no screen.
  expect(PRO_FEATURES).toContain('search');
  expect(withoutScreen([...SHIPPED_PRO_FEATURES, 'search'])).toEqual(['search']);
});

it('lists none of the features that are out of 3.0', () => {
  for (const id of ['search', 'smartEntry', 'voice']) {
    expect(SHIPPED_PRO_FEATURES).not.toContain(id);
  }
});
