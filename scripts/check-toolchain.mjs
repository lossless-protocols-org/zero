#!/usr/bin/env node
/**
 * The toolchain gate (launch item C-04), for the release script only: a
 * release is built with the tools the repository names, so it can be rebuilt
 * later, and the versions used are written down beside the symbols.
 *
 *   bun     package.json `packageManager`
 *   node    .nvmrc
 *   java    scripts/toolchain-pins.json `java` (major)       Android only
 *   NDK     android/build.gradle `ndkVersion`, installed     Android only
 *   Xcode   scripts/toolchain-pins.json `xcode`              iOS only
 *
 * Prints each version and refuses on any mismatch. Node only, no dependencies.
 *
 *   node scripts/check-toolchain.mjs <android|ios> [--write <file>]
 *
 * ZERO_TOOLCHAIN_ROOT points it at another tree (its tests); the tools come from PATH.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = process.env.ZERO_TOOLCHAIN_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [platform, flag, out, ...rest] = process.argv.slice(2);
if (!['android', 'ios'].includes(platform) || rest.length > 0 || (flag !== undefined && (flag !== '--write' || !out))) {
  console.error('Usage: node scripts/check-toolchain.mjs <android|ios> [--write <file>]');
  process.exit(1);
}

const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');
/** A tool's version text (stdout and stderr: java prints to stderr), or '' when it cannot be run. */
const said = (tool, ...args) => {
  const result = spawnSync(tool, args, {encoding: 'utf8'});
  return result.status === 0 ? `${result.stdout}${result.stderr}`.trim() : '';
};

const pins = JSON.parse(read('scripts/toolchain-pins.json'));
const lines = [];
const wrong = [];
const check = (name, found, wanted, ok = found === wanted) => {
  lines.push(`${name} ${found || '(not found)'}`);
  if (!ok) {
    wrong.push(`${name} is ${found || 'not found'}, the repository names ${wanted}`);
  }
};

const bunPin = /^bun@(.+)$/.exec(JSON.parse(read('package.json')).packageManager ?? '')?.[1];
check('bun', said('bun', '--version'), bunPin ?? '(no packageManager bun@x.y.z in package.json)');
check('node', process.version.replace(/^v/, ''), read('.nvmrc').trim().replace(/^v/, ''));

if (platform === 'android') {
  // openjdk version "17.0.20.1" 2026-08-18 LTS
  const java = /version "([^"]+)"/.exec(said('java', '-version'))?.[1] ?? '';
  check('java', java, `${pins.java}.x`, java.split('.')[0] === String(pins.java));

  const ndk = /ndkVersion\s*=\s*"([^"]+)"/.exec(read('android/build.gradle'))?.[1];
  let sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  if (!sdk && fs.existsSync(path.join(ROOT, 'android/local.properties'))) {
    sdk = /^sdk\.dir=(.+)$/m.exec(read('android/local.properties'))?.[1];
  }
  const properties = ndk && sdk ? path.join(sdk, 'ndk', ndk, 'source.properties') : '';
  const installed = properties && fs.existsSync(properties);
  const revision = installed ? /Pkg\.Revision\s*=\s*(\S+)/.exec(fs.readFileSync(properties, 'utf8'))?.[1] : '';
  // The folder is the pin; Pkg.Revision adds what the folder name hides ("28.0.12916984-beta3").
  check('ndk', revision ?? '', `${ndk} (android/build.gradle), installed in the SDK`, Boolean(revision));
  if (revision && revision !== ndk) {
    console.error(
      `check-toolchain: WARNING the NDK ${ndk} is a pre-release (${revision}); React Native tests with a stable one`,
    );
  }
} else {
  // Xcode 27.2\nBuild version 27B52
  const xcode = said('xcodebuild', '-version').split('\n').join(' ');
  check('xcode', xcode, `Xcode ${pins.xcode}`, xcode.startsWith(`Xcode ${pins.xcode} `));
}

console.log(lines.map(line => `check-toolchain: ${line}`).join('\n'));
if (wrong.length > 0) {
  for (const message of wrong) {
    console.error(`check-toolchain: FAILED ${message}`);
  }
  console.error('check-toolchain: install the named versions (or change the pins on purpose, in their own commit).');
  process.exit(1);
}
if (out) {
  fs.mkdirSync(path.dirname(out), {recursive: true});
  fs.writeFileSync(out, `${lines.join('\n')}\n`);
}
