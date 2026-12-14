#!/usr/bin/env node
/**
 * Release gate for C-24: the Licences screen lists the native Android libraries from two saved
 * Gradle listings (LICENSES/native/android-{play,foss}-runtime.txt), so `notices.mjs --check`
 * cannot see a native dependency that moved after they were saved: every test stays green and
 * the screen goes out of date without a word (final review, finding 4). This gate asks Gradle
 * for the release runtime classpath of both flavours now and refuses when either differs.
 *
 *   node scripts/check-native-notices.mjs [root]
 *
 * When it refuses, refresh the listings and the notices (the --native line in scripts/notices.mjs).
 * Offline: Gradle reads only its cache. No dependencies, no network.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const FLAVOURS = ['play', 'foss'];
const ANDROID = path.join(root, 'android');
const GRADLEW = path.join(ANDROID, 'gradlew');

/** Gradle's listing with line ends and trailing spaces made uniform, as the saved files are compared. */
const normalise = text =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trimEnd())
    .join('\n')
    .trim();

const stale = [];
for (const flavour of FLAVOURS) {
  const saved = path.join(root, 'LICENSES', 'native', `android-${flavour}-runtime.txt`);
  if (!fs.existsSync(saved)) {
    console.error(`native notices: ${path.relative(root, saved)} is missing.`);
    process.exit(1);
  }
  const run = spawnSync(
    GRADLEW,
    ['--offline', '-q', ':app:dependencies', '--configuration', `${flavour}ReleaseRuntimeClasspath`],
    {cwd: ANDROID, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
  );
  if (run.status !== 0) {
    console.error(
      `native notices: Gradle could not list the ${flavour} release runtime classpath.\n${run.stderr ?? ''}`,
    );
    process.exit(1);
  }
  if (normalise(run.stdout) !== normalise(fs.readFileSync(saved, 'utf8'))) {
    stale.push(flavour);
  }
}
if (stale.length > 0) {
  console.error(
    `native notices: the ${stale.join(' and ')} release runtime classpath differs from LICENSES/native, so the Licences screen is out of date.\n` +
      'Refresh it: save the Gradle listings, then node scripts/notices.mjs --native <play> <foss> <gradle home> && node scripts/notices.mjs',
  );
  process.exit(1);
}
console.log('native notices: the Android release runtime classpath matches LICENSES/native.');
