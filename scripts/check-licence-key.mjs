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
 * The sample must be a purchase of zero_pro, zero_pro_yearly or zero_key_check
 * (the capture build's hidden one-time product) captured while it was pending (purchaseState 4; launch items B-11, B-17): the repository is
 * public and the app accepts any purchase Play signed for it, so a committed
 * paid sample could be replayed to unlock the stock build. A pending one
 * proves the key equally and grants nothing (PlayFacts.kt).
 *
 * `--release` (scripts/release.sh passes it, nothing else does; launch item
 * C-08): a 3.x build with an empty key is refused, because that Play build
 * could not sell Pro. Without the switch an empty key still passes: the key
 * is the owner's to set, and `bun run check` and the test builds run this too.
 *
 * Node only, no dependencies. Exits 1 with the reason.
 *
 *   node scripts/check-licence-key.mjs [--release]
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
const GRADLE = 'android/app/build.gradle';
const PACKAGE = 'com.anotherwhy.zero';
/** The first major version with Pro (src/pro/appVersion.ts PRO_MAJOR). */
const PRO_MAJOR = 3;
/** Play's purchaseState for a purchase that is still pending: it grants nothing (PlayFacts.kt). */
const PENDING = 4;
/**
 * What the sample may be a purchase of: the subscriptions zero sells on Play
 * (PlayCatalogue.subscriptions), or zero_key_check (PurchaseSample.KEY_CHECK), a hidden one-time
 * product only the capture build buys, because Play offers no slow test card for an auto-renewing
 * subscription (references/qa/launch-3.0/B-17/CAPTURE.md §7). The app never grants or
 * acknowledges zero_key_check, and the sample must still be pending.
 */
const SAMPLE_PRODUCTS = ['zero_pro', 'zero_pro_yearly', 'zero_key_check'];

const fail = message => {
  console.error(`check-licence-key: ${message}`);
  process.exit(1);
};

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--release')) {
  fail('Usage: node scripts/check-licence-key.mjs [--release]');
}
const release = args[0] === '--release';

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
  if (release) {
    let gradle = '';
    try {
      gradle = fs.readFileSync(path.join(ROOT, GRADLE), 'utf8');
    } catch {
      // Read as "no versionName" below.
    }
    const versionName = /^\s*versionName\s+"(\d+)(\.\d+){1,2}"\s*$/m.exec(gradle);
    if (!versionName) {
      fail(`no versionName "x.y.z" in ${GRADLE}, so whether this is a Pro release cannot be read`);
    }
    if (Number(versionName[1]) >= PRO_MAJOR) {
      fail(
        `LICENCE_KEY is empty in ${CATALOGUE} and versionName is ${versionName[0].trim().split('"')[1]}. ` +
          'No purchase would verify, so this Play build could not sell Pro. Set the key and commit a pending sample purchase.',
      );
    }
  }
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
let purchase;
try {
  purchase = JSON.parse(sample.originalJson);
} catch {
  fail(`the signed purchase in ${SAMPLE} is not JSON`);
}
if (purchase?.packageName !== PACKAGE) {
  fail(`the signed purchase in ${SAMPLE} is for ${purchase?.packageName}, not ${PACKAGE}`);
}
if (purchase.purchaseState !== PENDING) {
  fail(
    `the signed purchase in ${SAMPLE} has purchaseState ${JSON.stringify(purchase.purchaseState)}. ` +
      `Commit one captured while pending (purchaseState ${PENDING}): a purchased sample in a public repository can be replayed to unlock the app.`,
  );
}
if (!SAMPLE_PRODUCTS.includes(purchase.productId)) {
  fail(
    `the signed purchase in ${SAMPLE} is of ${JSON.stringify(purchase.productId)}. ` +
      'Commit a pending purchase of zero_pro, zero_pro_yearly or zero_key_check.',
  );
}
console.log('check-licence-key: the licence key verifies a purchase Play signed for this app');
