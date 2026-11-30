#!/usr/bin/env node
/**
 * The Play licence key gate (audit 2026-11-29 M6). An empty key is safe: the
 * Play build sells nothing. A key that is set but wrong is not: Play takes the
 * money, the purchase never verifies, so it is never acknowledged, Play
 * refunds it after three days, and Pro never turns on. So a key that is set
 * must verify a purchase Play really signed for this app, committed as
 * android/app/src/testPlay/resources/play-licence-sample.json
 * ({"originalJson": "...", "signature": "..."}, from a test purchase on the
 * licence tester account). The same rule runs in Kotlin with the app's own
 * verifier (PurchaseVerifierTest.kt).
 *
 * Node only, no dependencies. Exits 1 with the reason.
 *
 *   node scripts/check-licence-key.mjs
 *
 * ZERO_LICENCE_ROOT points it at another tree (its tests).
 */
import {Buffer} from 'node:buffer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = process.env.ZERO_LICENCE_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CATALOGUE = 'android/app/src/play/java/com/anotherwhy/zero/billing/PlayCatalogue.kt';
const SAMPLE = 'android/app/src/testPlay/resources/play-licence-sample.json';
const PACKAGE = 'com.anotherwhy.zero';

const fail = message => {
  console.error(`check-licence-key: ${message}`);
  process.exit(1);
};

const catalogue = fs.readFileSync(path.join(ROOT, CATALOGUE), 'utf8');
const line = /^\s*const val LICENCE_KEY\s*=(.*)$/m.exec(catalogue);
if (!line) {
  fail(`no LICENCE_KEY constant in ${CATALOGUE}`);
}
// One plain Base64 string literal, or the gate cannot read what ships: a raw string, a sum of
// strings or a reference would read as empty and pass a key nobody checked.
const literal = /^\s*"([A-Za-z0-9+/=]*)"\s*$/.exec(line[1]);
if (!literal) {
  fail(`LICENCE_KEY must be one plain "…" Base64 string on its line in ${CATALOGUE}`);
}
const licenceKey = literal[1];
if (licenceKey === '') {
  console.log('check-licence-key: no licence key; the Play build sells nothing');
  process.exit(0);
}

let key;
try {
  key = crypto.createPublicKey({key: Buffer.from(licenceKey, 'base64'), format: 'der', type: 'spki'});
} catch {
  fail('LICENCE_KEY is not a Base64 RSA public key');
}
if (key.asymmetricKeyType !== 'rsa') {
  fail('LICENCE_KEY is not an RSA key');
}

let sample;
try {
  sample = JSON.parse(fs.readFileSync(path.join(ROOT, SAMPLE), 'utf8'));
} catch {
  fail(`a licence key is set, so ${SAMPLE} must hold a purchase Play signed`);
}
if (typeof sample?.originalJson !== 'string' || typeof sample?.signature !== 'string') {
  fail(`a licence key is set, so ${SAMPLE} must hold originalJson and signature`);
}
let verified = false;
try {
  verified = crypto.verify(
    'sha1',
    Buffer.from(sample.originalJson, 'utf8'),
    key,
    Buffer.from(sample.signature, 'base64'),
  );
} catch {
  verified = false;
}
if (!verified) {
  fail(`LICENCE_KEY does not verify the signed purchase in ${SAMPLE}: it is not this app's key`);
}
let packageName;
try {
  packageName = JSON.parse(sample.originalJson).packageName;
} catch {
  fail(`the signed purchase in ${SAMPLE} is not JSON`);
}
if (packageName !== PACKAGE) {
  fail(`the signed purchase in ${SAMPLE} is for ${packageName}, not ${PACKAGE}`);
}
console.log('check-licence-key: the licence key verifies a purchase Play signed for this app');
