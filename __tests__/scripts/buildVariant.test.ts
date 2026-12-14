/**
 * Launch item C-06: a test variant (forced Pro, another application id) is
 * built from a copy, and the working tree is never written. Until 2026-12-12
 * scripts/build-variant.sh rewrote src/pro/entitlement.ts in place
 * and put it back in a shell trap; a build killed hard left a tree where
 * everyone is Pro, and a release from that tree would have given Pro away
 * with no error.
 *
 * Run on a stub tree: a fake gradlew records what it was built with. The
 * whole stub tree is fingerprinted (path, mode, size, modified time, bytes),
 * so a write that is later undone is caught too.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {fromRoot} from '../harness/paths';

const ORIGINAL = 'export const isPro = (state: EntitlementState): boolean => PRO_STATES.includes(state);\n';
const FORCED = 'export const isPro = (_state: EntitlementState): boolean => true;\n';
const SCRIPT = 'scripts/build-variant.sh';

const made: string[] = [];
afterAll(() => {
  for (const dir of made) {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

type Gradlew = 'builds' | 'fails' | 'hangs' | 'leaves no map';

/** A stub working tree in its own parent folder (the build copy is made beside the tree). */
const stubTree = (gradlew: Gradlew): {root: string; copy: string; parent: string} => {
  const parent = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'variant-copy-')));
  made.push(parent);
  const root = path.join(parent, 'tree');
  const put = (relative: string, text: string, mode?: number): void => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, text, mode === undefined ? undefined : {mode});
  };
  put(SCRIPT, fs.readFileSync(fromRoot(...SCRIPT.split('/')), 'utf8'));
  put('src/pro/entitlement.ts', ORIGINAL);
  put('src/app.ts', 'export const app = 1;\n');
  put('node_modules/some-dep/index.js', 'module.exports = 1;\n');
  put('android/app/build.gradle', 'applicationId "com.anotherwhy.zero"\ndef qaIdSuffix = ".qa"\n');
  put('android/app/src/qa/res/values/strings.xml', '<string name="app_name">zero QA</string>\n');
  put(
    'android/app/src/qa/res/xml/shortcuts.xml',
    '<shortcut><intent android:targetPackage="com.anotherwhy.zero.qa" /></shortcut>\n',
  );
  // The stub build records, outside both trees, where it ran and what it was given.
  put(
    'android/gradlew',
    [
      '#!/usr/bin/env bash',
      'pwd -P > "$RECORD/built-in.txt"',
      'cp ../src/pro/entitlement.ts "$RECORD/built-entitlement.ts"',
      'cp app/build.gradle "$RECORD/built-build.gradle"',
      gradlew === 'hangs' ? 'touch "$RECORD/build-started"; sleep 600' : '',
      gradlew === 'fails' ? 'echo "build failed"; exit 1' : '',
      // As Metro does: the source map carries the source the bundle was made from.
      gradlew === 'leaves no map'
        ? ''
        : 'mkdir -p app/build/generated/sourcemaps/react/playQa && cp ../src/pro/entitlement.ts app/build/generated/sourcemaps/react/playQa/index.android.bundle.map',
      'mkdir -p app/build/outputs/apk/play/qa && echo apk > app/build/outputs/apk/play/qa/app-play-qa.apk',
    ].join('\n'),
    0o755,
  );
  return {root, copy: path.join(parent, '.zero-variant-build-tree'), parent};
};

/** Every file and folder of a tree: path, type, mode, size, modified time and bytes. */
const fingerprint = (root: string): string => {
  const hash = crypto.createHash('sha256');
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(dir, entry.name);
      const stat = fs.lstatSync(file);
      hash.update(`${path.relative(root, file)}|${entry.isDirectory() ? 'd' : 'f'}|${stat.mode}|${stat.mtimeMs}|`);
      if (entry.isDirectory()) {
        walk(file);
      } else {
        hash.update(`${stat.size}|`);
        hash.update(fs.readFileSync(file));
      }
    }
  };
  walk(root);
  return hash.digest('hex');
};

const args = (root: string, pro: '0' | '1', extra: string[] = []): string[] => [
  path.join(root, SCRIPT),
  ...extra,
  '.e2e',
  'zero E2E',
  pro,
  path.join(path.dirname(root), 'out.apk'),
];

const run = (root: string, pro: '0' | '1', extra: string[] = [], env: NodeJS.ProcessEnv = {}) =>
  spawnSync('bash', args(root, pro, extra), {
    env: {...process.env, RECORD: path.dirname(root), ...env},
    encoding: 'utf8',
  });

const read = (...parts: string[]): string => fs.readFileSync(path.join(...parts), 'utf8');

describe('build-variant.sh never writes in the working tree', () => {
  it('builds a forced-Pro variant in a copy beside the tree', () => {
    const {root, copy, parent} = stubTree('builds');
    const before = fingerprint(root);
    const result = run(root, '1');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(fingerprint(root)).toBe(before);
    // The build ran in the copy, on the forced entitlement and the variant's id.
    expect(read(parent, 'built-in.txt').trim()).toBe(path.join(copy, 'android'));
    expect(read(parent, 'built-entitlement.ts')).toBe(FORCED);
    expect(read(parent, 'built-build.gradle')).toContain('def qaIdSuffix = ".e2e"');
    expect(read(parent, 'out.apk')).toBe('apk\n');
    // The copy is marked, has its dependencies, and is not a git checkout.
    expect(fs.existsSync(path.join(copy, 'VARIANT_COPY'))).toBe(true);
    expect(read(copy, 'node_modules/some-dep/index.js')).toBe('module.exports = 1;\n');
    expect(fs.existsSync(path.join(copy, '.git'))).toBe(false);
  });

  it('a dry run patches the copy and leaves the tree untouched', () => {
    const {root, copy, parent} = stubTree('builds');
    const before = fingerprint(root);
    const result = run(root, '1', ['--dry-run']);
    expect(result.status).toBe(0);
    expect(fingerprint(root)).toBe(before);
    expect(read(copy, 'src/pro/entitlement.ts')).toBe(FORCED);
    expect(read(root, 'src/pro/entitlement.ts')).toBe(ORIGINAL);
    expect(fs.existsSync(path.join(parent, 'built-in.txt'))).toBe(false);
  });

  it('leaves the tree untouched when the build fails', () => {
    const {root, parent} = stubTree('fails');
    const before = fingerprint(root);
    const result = run(root, '1');
    expect(result.status).not.toBe(0);
    expect(fingerprint(root)).toBe(before);
    expect(fs.existsSync(path.join(parent, 'out.apk'))).toBe(false);
  });

  it('leaves the tree untouched when the build is killed part-way (SIGKILL, no trap can run)', async () => {
    const {root, copy, parent} = stubTree('hangs');
    const before = fingerprint(root);
    const child = spawn('bash', args(root, '1'), {
      env: {...process.env, RECORD: parent},
      detached: true, // its own process group, so the kill takes the script and its build together
      stdio: 'ignore',
    });
    const exited = new Promise<NodeJS.Signals | null>(resolve => {
      child.on('exit', (_code, signal) => {
        resolve(signal);
      });
    });
    const started = path.join(parent, 'build-started');
    const deadline = Date.now() + 20_000;
    while (!fs.existsSync(started) && Date.now() < deadline) {
      await new Promise(resolve => {
        setTimeout(resolve, 50);
      });
    }
    const didStart = fs.existsSync(started);
    const copied = path.join(copy, 'src/pro/entitlement.ts');
    const copyAtKill = fs.existsSync(copied) ? read(copied) : undefined;
    const {pid} = child;
    if (pid === undefined) {
      throw new Error('the script did not start');
    }
    // Kill before any check, so a failed check never leaves the stub build running.
    process.kill(-pid, 'SIGKILL');
    expect(await exited).toBe('SIGKILL');
    expect(didStart).toBe(true);
    // The copy was patched at the kill: this is the state a kill used to leave in the tree.
    expect(copyAtKill).toBe(FORCED);
    expect(fingerprint(root)).toBe(before);
    expect(read(root, 'src/pro/entitlement.ts')).toBe(ORIGINAL);
  }, 30_000);

  it('the next build starts from the tree again: a Free variant after a Pro one is not forced', () => {
    const {root, copy, parent} = stubTree('builds');
    expect(run(root, '1').status).toBe(0);
    expect(read(parent, 'built-entitlement.ts')).toBe(FORCED);
    const result = run(root, '0');
    expect(result.status).toBe(0);
    expect(read(parent, 'built-entitlement.ts')).toBe(ORIGINAL);
    expect(read(copy, 'src/pro/entitlement.ts')).toBe(ORIGINAL);
  });

  it('refuses a build copy inside the working tree, and an empty id suffix', () => {
    const {root} = stubTree('builds');
    const before = fingerprint(root);
    const inside = run(root, '1', [], {ZERO_VARIANT_DIR: path.join(root, 'android', 'copy')});
    expect(inside.status).not.toBe(0);
    expect(inside.stderr).toMatch(/inside the working tree/);
    expect(fingerprint(root)).toBe(before);
    const noSuffix = spawnSync('bash', [path.join(root, SCRIPT), '', 'zero', '1', path.join(root, 'out.apk')], {
      encoding: 'utf8',
    });
    expect(noSuffix.status).not.toBe(0);
    expect(noSuffix.stderr).toMatch(/id suffix/);
    expect(fs.existsSync(path.join(root, 'out.apk'))).toBe(false);
    expect(fingerprint(root)).toBe(before);
  });
});

it('fails a build that left no source map: an unchecked bundle is not a proven variant (review finding 9)', () => {
  const {root, parent} = stubTree('leaves no map');
  const out = path.join(parent, 'out.apk');
  const result = spawnSync('bash', [path.join(root, SCRIPT), '.e2e', 'zero E2E', '1', out], {
    env: {...process.env, RECORD: parent},
    encoding: 'utf8',
  });
  expect(`${result.stdout}${result.stderr}`).toMatch(/FAILED: no source map at /);
  expect(result.status).not.toBe(0);
  expect(fs.existsSync(out)).toBe(false);
  // The build did run; only the proof is missing.
  expect(fs.existsSync(path.join(parent, 'built-in.txt'))).toBe(true);
});
