/**
 * Launch items C-08 and B-11, on top of the M6 gate (checkLicenceKey.test.ts).
 *
 * C-08: `--release` (passed by scripts/release.sh only) refuses a 3.x Play
 * build with an empty licence key: no purchase would verify, so that build
 * could not sell Pro. Without the switch an empty key still passes, because
 * the key is the owner's to set and `bun run check` runs the script too.
 *
 * B-11: the committed sample must be a purchase captured while pending
 * (purchaseState 4). The repository is public and the app accepts any purchase
 * Play signed for it, so a committed purchased sample could be replayed to
 * unlock the stock build. This holds in every mode.
 */
import {spawnSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const SCRIPT = fromRoot('scripts', 'check-licence-key.mjs');
const play = crypto.generateKeyPairSync('rsa', {modulusLength: 2048});
const KEY = play.publicKey.export({format: 'der', type: 'spki'}).toString('base64');
const sampleOf = (fields: Record<string, unknown>) => {
  const originalJson = JSON.stringify({
    orderId: 'GPA.1',
    packageName: 'com.anotherwhy.zero',
    productId: 'zero_pro_yearly',
    purchaseToken: 't',
    ...fields,
  });
  const signature = crypto.sign('sha1', Buffer.from(originalJson, 'utf8'), play.privateKey).toString('base64');
  return {originalJson, signature};
};

interface Tree {
  key?: string;
  sample?: unknown;
  /** The android/app/build.gradle text; no file when null. */
  gradle?: string | null;
}
const run = (args: string[], {key = '', sample, gradle = 'versionCode 40\n        versionName "3.0.0"\n'}: Tree) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'licence-release-'));
  const put = (relative: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), {recursive: true});
    fs.writeFileSync(path.join(root, relative), text);
  };
  put(
    'android/app/src/play/java/com/anotherwhy/zero/billing/PlayCatalogue.kt',
    `object PlayCatalogue {\n  const val LICENCE_KEY = "${key}"\n}\n`,
  );
  if (gradle !== null) {
    put('android/app/build.gradle', gradle);
  }
  if (sample !== undefined) {
    put('android/app/src/testPlay/resources/play-licence-sample.json', JSON.stringify(sample));
  }
  const result = spawnSync('node', [SCRIPT, ...args], {
    env: {...process.env, ZERO_LICENCE_ROOT: root},
    encoding: 'utf8',
  });
  fs.rmSync(root, {recursive: true, force: true});
  return {code: result.status, said: `${result.stdout}${result.stderr}`};
};

describe('C-08: --release', () => {
  it('refuses version 3.0.0 with an empty key, and names the constant', () => {
    const result = run(['--release'], {});
    expect(result.said).toMatch(/LICENCE_KEY is empty/);
    expect(result.said).toMatch(/3\.0\.0/);
    expect(result.code).toBe(1);
  });

  it('still passes an empty key without the switch at 3.0.0 (bun run check, test and variant builds)', () => {
    const result = run([], {});
    expect(result.said).toContain('no licence key');
    expect(result.code).toBe(0);
  });

  it('passes an empty key on a version before Pro', () => {
    expect(run(['--release'], {gradle: 'versionCode 24\n        versionName "2.8.0"\n'}).code).toBe(0);
  });

  it('passes 3.0.0 with a key that verifies a pending purchase', () => {
    const result = run(['--release'], {key: KEY, sample: sampleOf({purchaseState: 4})});
    expect(result.said).toContain('verifies');
    expect(result.code).toBe(0);
  });

  it('refuses when it cannot read the version, rather than reading it as an old one', () => {
    for (const gradle of [null, 'versionCode 40\n']) {
      const result = run(['--release'], {gradle});
      expect(result.said).toMatch(/versionName/);
      expect(result.code).toBe(1);
    }
  });

  it('refuses any other argument', () => {
    const result = run(['--relase'], {});
    expect(result.said).toMatch(/Usage/);
    expect(result.code).toBe(1);
  });
});

describe('B-11: the committed sample grants nothing', () => {
  // Cast: an empty array literal needs its element type.
  it.each([[[] as string[]], [['--release']]])('passes a pending purchase (purchaseState 4) with %j', args => {
    expect(run(args, {key: KEY, sample: sampleOf({purchaseState: 4})}).code).toBe(0);
  });

  it.each([
    ['purchased', {purchaseState: 0}],
    ['cancelled', {purchaseState: 1}],
    ['with no purchaseState', {}],
    ['with the state as text', {purchaseState: '4'}],
  ])('refuses a correctly signed sample that is %s', (_name, fields) => {
    for (const args of [[], ['--release']]) {
      const result = run(args, {key: KEY, sample: sampleOf(fields)});
      expect(result.said).toMatch(/purchaseState 4/);
      expect(result.code).toBe(1);
    }
  });
});
