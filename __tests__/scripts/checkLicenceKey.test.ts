/**
 * M6 (audit 2026-11-29): the Play licence key gate. An empty key passes (the
 * build sells nothing); a key that is set must verify a purchase Play signed
 * for this app. Each case builds a tiny tree and runs the real script; a key
 * pair made here stands in for Play's.
 */
import {spawnSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const SCRIPT = fromRoot('scripts', 'check-licence-key.mjs');
const play = crypto.generateKeyPairSync('rsa', {modulusLength: 2048});
const forger = crypto.generateKeyPairSync('rsa', {modulusLength: 2048});
const keyOf = (pair: crypto.KeyPairKeyObjectResult) =>
  pair.publicKey.export({format: 'der', type: 'spki'}).toString('base64');
const purchase = (packageName = 'com.anotherwhy.zero') =>
  JSON.stringify({orderId: 'GPA.1', packageName, productId: 'zero_pro_lifetime', purchaseState: 0, purchaseToken: 't'});
const sign = (json: string, by = play) =>
  crypto.sign('sha1', Buffer.from(json, 'utf8'), by.privateKey).toString('base64');

const run = (licenceKey: string, sample?: unknown, line = `const val LICENCE_KEY = "${licenceKey}"`) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'licence-'));
  const billing = path.join(root, 'android/app/src/play/java/com/anotherwhy/zero/billing');
  fs.mkdirSync(billing, {recursive: true});
  fs.writeFileSync(path.join(billing, 'PlayCatalogue.kt'), `object PlayCatalogue {\n  ${line}\n}\n`);
  if (sample !== undefined) {
    const resources = path.join(root, 'android/app/src/testPlay/resources');
    fs.mkdirSync(resources, {recursive: true});
    fs.writeFileSync(path.join(resources, 'play-licence-sample.json'), JSON.stringify(sample));
  }
  const result = spawnSync('node', [SCRIPT], {env: {...process.env, ZERO_LICENCE_ROOT: root}, encoding: 'utf8'});
  fs.rmSync(root, {recursive: true, force: true});
  return {code: result.status, said: `${result.stdout}${result.stderr}`};
};

it('passes the tree as it is: the key is still empty, so nothing is sold', () => {
  const result = spawnSync('node', [SCRIPT], {encoding: 'utf8'});
  expect(result.stdout).toContain('no licence key');
  expect(result.status).toBe(0);
});

it('passes an empty key whatever the sample holds', () => {
  expect(run('', {originalJson: null, signature: null}).code).toBe(0);
  expect(run('').code).toBe(0);
});

it("passes a key that verifies Play's signature over a purchase for this app", () => {
  const json = purchase();
  const result = run(keyOf(play), {originalJson: json, signature: sign(json)});
  expect(result.said).toContain('verifies');
  expect(result.code).toBe(0);
});

it('fails a set key with no signed sample to prove it', () => {
  expect(run(keyOf(play)).said).toMatch(/must hold a purchase/);
  expect(run(keyOf(play), {originalJson: null, signature: null}).said).toMatch(/must hold originalJson/);
  expect(run(keyOf(play)).code).toBe(1);
});

it("fails a well-formed key that is not this app's (the trap: Play takes money, Pro never turns on)", () => {
  const json = purchase();
  const result = run(keyOf(forger), {originalJson: json, signature: sign(json)});
  expect(result.said).toMatch(/not this app's key/);
  expect(result.code).toBe(1);
});

it('fails a key that is not a key, a changed purchase, and a purchase of another app', () => {
  const json = purchase();
  expect(run('not a key', {originalJson: json, signature: sign(json)}).code).toBe(1);
  expect(
    run(keyOf(play), {originalJson: json.replace('zero_pro_lifetime', 'zero_pro'), signature: sign(json)}).code,
  ).toBe(1);
  const other = purchase('com.anotherwhy.zero.qa');
  const result = run(keyOf(play), {originalJson: other, signature: sign(other)});
  expect(result.said).toMatch(/not com\.anotherwhy\.zero/);
  expect(result.code).toBe(1);
});

it('fails a key it cannot read as one plain string, rather than reading it as empty', () => {
  const key = keyOf(play);
  for (const line of [
    `const val LICENCE_KEY = """${key}"""`,
    `const val LICENCE_KEY = "" + "${key}"`,
    'const val LICENCE_KEY = SOME_OTHER_KEY',
  ]) {
    const result = run('', undefined, line);
    expect(result.said).toMatch(/one plain/);
    expect(result.code).toBe(1);
  }
  expect(run('', undefined, 'val somethingElse = ""').said).toMatch(/no LICENCE_KEY/);
});
