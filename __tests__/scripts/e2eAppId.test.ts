/**
 * No Maestro flow may name the store app. Most flows start with
 * `launchApp: clearState: true`, and Maestro launches a subflow under the
 * subflow's own appId (measured on Maestro 2.13.0, launch fix run W0), so a
 * flow or a common/ subflow headed `appId: com.anotherwhy.zero` clears the
 * owner's real data on any device that has the store app. Every flow takes
 * its id from the command line (-e APP_ID=com.anotherwhy.zero.<suffix>) and
 * starts with a guard that fails before anything is launched when the id is
 * missing or is not a test id.
 *
 * A test id is one of an explicit list of disposable apps
 * (__tests__/e2e/test-app-ids.json), not any suffix: `.qa`, `.v2`, `.v3` and
 * `.demo` are the owner's own builds and can hold the owner's walk data
 * (review finding 4).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fromRoot} from '../harness/paths';

const E2E = fromRoot('__tests__', 'e2e');
// Cast: with no encoding or withFileTypes, readdirSync returns names as strings.
const flows = (fs.readdirSync(E2E, {recursive: true}) as string[])
  .filter(name => /\.ya?ml$/.test(name))
  .map(name => name.split(path.sep).join('/'))
  .sort();

// Cast: the test-app id list is this repository's own file; a wrong shape fails the assertions below.
const LIST = JSON.parse(fs.readFileSync(path.join(E2E, 'test-app-ids.json'), 'utf8')) as {
  prefix: string;
  suffixes: string[];
};
const TEST_IDS = LIST.suffixes.map(suffix => `${LIST.prefix}.${suffix}`);
const CONDITION = `typeof APP_ID === 'string' && [${TEST_IDS.map(id => `'${id}'`).join(', ')}].indexOf(APP_ID) >= 0`;
const GUARD = [
  '- assertTrue:',
  `    condition: \${${CONDITION}}`,
  "    label: 'APP_ID is one of the disposable test ids (__tests__/e2e/test-app-ids.json), never the store app or an owner build'",
].join('\n');
/** The guard's condition as Maestro evaluates it: JavaScript with APP_ID in scope, or not defined at all. */
const allows = (appId: string | undefined): boolean =>
  // runInNewContext returns any; the condition is a comparison, so its result is a boolean.
  vm.runInNewContext(CONDITION, appId === undefined ? {} : {APP_ID: appId}) as boolean;
/** A flow's two parts: the header above `---` and the commands below, without comments and blank lines. */
const parts = (name: string) => {
  const [head = '', ...rest] = fs.readFileSync(path.join(E2E, name), 'utf8').split('\n---\n');
  const lines = (text: string) => text.split('\n').filter(line => line.trim() !== '' && !/^\s*#/.test(line));
  return {head: lines(head), commands: lines(rest.join('\n---\n')).join('\n')};
};

it('the flows README names no owner build as an id to run against', () => {
  const readme = fs.readFileSync(path.join(E2E, 'README.md'), 'utf8');
  for (const [, id] of readme.matchAll(/APP_ID=(com\.[a-z0-9.]+)/g)) {
    expect(TEST_IDS).toContain(id);
  }
});

it('finds the flows (the iOS ones, their common/ subflows, the Android ones)', () => {
  expect(flows.length).toBeGreaterThanOrEqual(18);
  expect(flows).toEqual(expect.arrayContaining(['first-run.yaml', 'ios/common/restore-small.yaml']));
});

describe('the list of test ids', () => {
  it('is the disposable apps and nothing else', () => {
    expect(LIST.prefix).toBe('com.anotherwhy.zero');
    expect([...LIST.suffixes].sort()).toEqual(['e2e', 'e2efree', 'free', 'freedata', 'pro', 'prodata', 'upgrade']);
  });

  it('the guard passes each of them', () => {
    for (const id of TEST_IDS) {
      expect(allows(id)).toBe(true);
    }
  });

  it.each([
    ['the store app', 'com.anotherwhy.zero'],
    ['the owner QA build', 'com.anotherwhy.zero.qa'],
    ['the owner walk build', 'com.anotherwhy.zero.v2'],
    ['the owner walk build', 'com.anotherwhy.zero.v3'],
    ['the owner demo build', 'com.anotherwhy.zero.demo'],
    ['an unknown suffix', 'com.anotherwhy.zero.e2e2'],
    ['a longer id', 'com.anotherwhy.zero.e2e.more'],
    ['another app', 'com.example.e2e'],
    ['an empty id', ''],
    ['no id at all', undefined],
  ])('the guard refuses %s (%s)', (_what, id) => {
    expect(allows(id)).toBe(false);
  });
});

describe.each(flows)('%s', name => {
  const {head, commands} = parts(name);

  it('takes its app id from the command line, with no default', () => {
    expect(head).toEqual(['appId: ${APP_ID}']);
  });

  it('starts with the guard, before anything is launched or cleared', () => {
    expect(commands.startsWith(`${GUARD}\n`)).toBe(true);
  });

  it('names the store id nowhere else, and never sets APP_ID itself', () => {
    const rest = commands.slice(GUARD.length);
    // The store id is the test ids' prefix: it may only be followed by a dot and a suffix.
    expect(rest).not.toMatch(/com\.anotherwhy\.zero(?!\.[a-z0-9])/);
    expect(rest).not.toMatch(/^\s*APP_ID\s*:/m);
    expect(rest).not.toMatch(/^\s*appId\s*:/m);
  });
});

it('bun run test:e2e and the CI workflow pass a test id', () => {
  // Cast: package.json has a scripts object of strings.
  const pkg = JSON.parse(fs.readFileSync(fromRoot('package.json'), 'utf8')) as {scripts: Record<string, string>};
  expect(pkg.scripts['test:e2e']).toMatch(/-e APP_ID=com\.anotherwhy\.zero\.e2e$/);
  const workflow = fs.readFileSync(fromRoot('.github', 'workflows', 'e2e.yml'), 'utf8');
  const ids = [...workflow.matchAll(/APP_ID=(\S+)/g)].map(match => match[1] ?? '');
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) {
    expect(TEST_IDS).toContain(id);
  }
  // CI builds the app under the id it then drives, on an emulator that holds nothing else.
  expect(workflow).toMatch(/qaIdSuffix = "\.e2e"/);
});
