/**
 * The static launcher shortcuts (long-press zero's icon) open the build they
 * belong to. Their targetPackage must be a literal — the launcher does not
 * resolve a resource reference there (found on the Moto, 2026-11-09: the
 * shortcut started "@2131755039" and failed) — so each build has its own copy
 * and this pins each copy to that build's application id (build.gradle).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fromRoot} from '../harness/paths';

const gradle = fs.readFileSync(fromRoot('android', 'app', 'build.gradle'), 'utf8');
const applicationId = /applicationId "([^"]+)"/.exec(gradle)?.[1];
const qaSuffix = /def qaIdSuffix = "([^"]+)"/.exec(gradle)?.[1];

const targetsOf = (sourceSet: string): string[] => {
  const xml = fs.readFileSync(fromRoot('android', 'app', 'src', sourceSet, 'res', 'xml', 'shortcuts.xml'), 'utf8');
  return [...xml.matchAll(/android:targetPackage="([^"]+)"/g)].map(([, value]) => value ?? '');
};

it('reads the ids from build.gradle', () => {
  expect(applicationId).toBe('com.anotherwhy.zero');
  expect(qaSuffix).toBe('.qa');
});

it.each([
  ['main', () => applicationId],
  ['qa', () => `${applicationId}${qaSuffix}`],
])('the %s build opens itself, by a literal package', (sourceSet, id) => {
  const targets = targetsOf(sourceSet);
  expect(targets.length).toBeGreaterThan(0);
  expect(new Set(targets)).toEqual(new Set([id()]));
});

/**
 * manual-2026-12 F30 (A-095, B12): scripts/build-variant.sh builds
 * the QA build under another id (.e2e) but left the QA copy's shortcuts on
 * com.anotherwhy.zero.qa, so the installed variant's static shortcuts started
 * an app that was not there. Run on a stub tree: a fake gradlew records the
 * shortcuts it was built with.
 */
describe('build-variant.sh', () => {
  const realShortcuts = fs.readFileSync(fromRoot('android', 'app', 'src', 'qa', 'res', 'xml', 'shortcuts.xml'), 'utf8');

  const stubTree = (buildFails: boolean) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'build-variant-'));
    const put = (relative: string, text: string, mode?: number): void => {
      const file = path.join(root, relative);
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(file, text, mode === undefined ? undefined : {mode});
    };
    put('scripts/build-variant.sh', fs.readFileSync(fromRoot('scripts', 'build-variant.sh'), 'utf8'));
    put(
      'src/pro/entitlement.ts',
      'export const isPro = (state: EntitlementState): boolean => PRO_STATES.includes(state);\n',
    );
    put('android/app/build.gradle', `applicationId "${applicationId ?? ''}"\ndef qaIdSuffix = ".qa"\n`);
    put('android/app/src/qa/res/values/strings.xml', '<string name="app_name">zero QA</string>\n');
    put('android/app/src/qa/res/xml/shortcuts.xml', realShortcuts);
    // The stub build keeps the shortcuts it saw, then makes an APK (or fails, as a real build can).
    put(
      'android/gradlew',
      [
        '#!/usr/bin/env bash',
        'cp app/src/qa/res/xml/shortcuts.xml "$ROOT/built-shortcuts.xml"',
        buildFails ? 'echo "build failed"; exit 1' : '',
        // As Metro does: the source map carries the source the bundle was made from.
        'mkdir -p app/build/generated/sourcemaps/react/playQa && cp ../src/pro/entitlement.ts app/build/generated/sourcemaps/react/playQa/index.android.bundle.map',
        'mkdir -p app/build/outputs/apk/play/qa && echo apk > app/build/outputs/apk/play/qa/app-play-qa.apk',
      ].join('\n'),
      0o755,
    );
    return root;
  };

  const run = (root: string) =>
    spawnSync(
      'bash',
      [path.join(root, 'scripts/build-variant.sh'), '.e2e', 'zero E2E', '1', path.join(root, 'out.apk')],
      {env: {...process.env, ROOT: root}, encoding: 'utf8'},
    );

  it('builds the variant with shortcuts that open that variant, then restores the QA copy byte for byte', () => {
    const root = stubTree(false);
    const result = run(root);
    expect(result.status).toBe(0);
    const built = fs.readFileSync(path.join(root, 'built-shortcuts.xml'), 'utf8');
    const targets = [...built.matchAll(/android:targetPackage="([^"]+)"/g)].map(([, value]) => value);
    expect(targets.length).toBeGreaterThan(0);
    expect(new Set(targets)).toEqual(new Set([`${applicationId ?? ''}.e2e`]));
    expect(fs.readFileSync(path.join(root, 'android/app/src/qa/res/xml/shortcuts.xml'), 'utf8')).toBe(realShortcuts);
  });

  it('restores the QA shortcuts when the build fails', () => {
    const root = stubTree(true);
    const result = run(root);
    expect(result.status).not.toBe(0);
    expect(fs.readFileSync(path.join(root, 'android/app/src/qa/res/xml/shortcuts.xml'), 'utf8')).toBe(realShortcuts);
  });
});
