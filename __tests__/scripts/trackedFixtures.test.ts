/**
 * Launch item C-01: every file a test reads is in the repository. The folders
 * `references/` and `handbook/` are gitignored and exist on one Mac only, so a
 * test that reads them passes there and fails on a clean clone (it failed the
 * only CI run on this branch). No test file may build a path into them, and
 * nothing under the fixture folders may be ignored by git.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fromRoot, REPO_ROOT} from '../harness/paths';

const TESTS = fromRoot('__tests__');
// Cast: with no encoding or withFileTypes, readdirSync returns names as strings.
const sources = (fs.readdirSync(TESTS, {recursive: true}) as string[])
  .filter(name => /\.(ts|tsx|js|mjs|cjs|sh)$/.test(name) && !name.includes(`${path.sep}frozen${path.sep}`))
  .map(name => name.split(path.sep).join('/'));

/** Code only: block comments, JSDoc lines and line comments name the folders as documentation. */
const code = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter(line => !/^\s*(\/\/|#)/.test(line))
    .join('\n');
// 'references' or "handbook" as a whole path part: fromRoot('references', …), 'references/qa/…', "$ROOT/references/…".
const IGNORED_FOLDER = /(['"`/])(references|handbook)(['"`/])/;

it('no test or test script reads the gitignored folders', () => {
  expect(sources.length).toBeGreaterThan(400);
  const readers = sources.filter(name => {
    // This file names the folders in its own pattern.
    if (name === 'scripts/trackedFixtures.test.ts') {
      return false;
    }
    return IGNORED_FOLDER.test(code(fs.readFileSync(path.join(TESTS, name), 'utf8')));
  });
  // The one known reader: it copies the QA backups onto a simulator by hand and is run by no test.
  expect(readers).toEqual(['e2e/ios/push-fixtures.sh']);
});

it('the pattern catches the three forms the old readers used', () => {
  expect(IGNORED_FOLDER.test("fs.readdirSync(fromRoot('references', 'test_data'))")).toBe(true);
  expect(IGNORED_FOLDER.test("const SCRIPT = 'references/qa/e2e/build-variant.sh';")).toBe(true);
  expect(IGNORED_FOLDER.test('cp "$ROOT/handbook/x" y')).toBe(true);
  expect(IGNORED_FOLDER.test(code('/** (references/qa/QA_BRIEF.md) */\n// references/ note\nconst x = 1;'))).toBe(
    false,
  );
});

it('git ignores nothing under the fixture folders, the contracts or the scripts', () => {
  const folders = ['__tests__/fixtures', '__tests__/contract/fixtures', 'contracts', 'scripts'];
  const files = folders.flatMap(folder =>
    // Cast: with no encoding or withFileTypes, readdirSync returns names as strings.
    (fs.readdirSync(fromRoot(folder), {recursive: true}) as string[])
      .map(name => path.join(folder, name))
      .filter(name => fs.statSync(path.join(REPO_ROOT, name)).isFile()),
  );
  expect(files.length).toBeGreaterThan(20);
  // Exit 1 and no output: no path given is ignored. (Exit 128, not a git checkout: nothing to check.)
  const result = spawnSync('git', ['check-ignore', '--stdin'], {
    cwd: REPO_ROOT,
    input: files.join('\n'),
    encoding: 'utf8',
  });
  if (result.status !== 128) {
    expect(result.stdout).toBe('');
    expect(result.status).toBe(1);
  }
});
