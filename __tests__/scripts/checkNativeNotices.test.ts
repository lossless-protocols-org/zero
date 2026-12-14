/**
 * C-24, final review finding 4: the release refuses when the native Android libraries moved
 * after the Licences screen's listings were saved. Gradle is a stub that prints a listing.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const script = path.resolve(__dirname, '../../scripts/check-native-notices.mjs');
const LISTING = '\n+--- com.android.billingclient:billing:9.1.0\n\\--- androidx.core:core:1.16.0\n';

const makeTree = (gradlePrints: string, gradleExit = 0): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'native-notices-'));
  fs.mkdirSync(path.join(root, 'LICENSES', 'native'), {recursive: true});
  fs.mkdirSync(path.join(root, 'android'));
  for (const flavour of ['play', 'foss']) {
    fs.writeFileSync(path.join(root, 'LICENSES', 'native', `android-${flavour}-runtime.txt`), LISTING);
  }
  const gradlew = path.join(root, 'android', 'gradlew');
  fs.writeFileSync(gradlew, `#!/usr/bin/env bash\nprintf '%s' '${gradlePrints}'\nexit ${gradleExit}\n`);
  fs.chmodSync(gradlew, 0o755);
  return root;
};

const run = (root: string) => spawnSync('node', [script, root], {encoding: 'utf8'});

it('passes when Gradle lists what the saved listings hold (line ends and trailing spaces aside)', () => {
  const result = run(makeTree(`${LISTING.replace(/\n/g, '  \n')}\n`));
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
});

it('refuses when a native library moved', () => {
  const result = run(makeTree(LISTING.replace('1.16.0', '1.17.0')));
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/play and foss release runtime classpath differs/);
});

it('refuses when Gradle cannot list the classpath, and when a listing is missing', () => {
  expect(run(makeTree(LISTING, 1)).status).toBe(1);
  const root = makeTree(LISTING);
  fs.rmSync(path.join(root, 'LICENSES', 'native', 'android-foss-runtime.txt'));
  const result = run(root);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/android-foss-runtime.txt is missing/);
});
