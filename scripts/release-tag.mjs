#!/usr/bin/env node
/**
 * The release tag rule (launch items C-09 and C-14): prints the one tag the
 * commit being built must carry. scripts/release.sh and
 * .github/workflows/release.yml both ask this script and accept no other tag.
 *
 *   v<version>            the first build of a version      v2.7.1, v2.8.0, v3.0.0
 *   v<version>-b<build>   a later build of that version     v3.0.0-b41
 *
 * Every store build has its own tag and a published tag never moves. When a
 * store rejects build 40 of 3.0.0, `bun run version:set --build` makes build
 * 41 in a new commit; v3.0.0 stays on build 40's commit for good, and the new
 * commit is tagged v3.0.0-b41. zero is GPL-3.0: the source of each build that
 * was ever uploaded stays reachable under its own name.
 *
 * Which form applies is read from the checkout, not chosen: the plain tag
 * when v<version> does not exist yet or is on this commit; the build form
 * when v<version> is on another commit. In that case the build number must be
 * above the first build's, so two commits can never share a build number.
 *
 * The build number is `versionCode` in android/app/build.gradle, and every
 * CURRENT_PROJECT_VERSION in the Xcode project must equal it.
 *
 * Node and git only, no dependencies. Prints the tag and exits 0, or exits 1
 * with the reason on stderr and prints nothing.
 *
 *   node scripts/release-tag.mjs
 *
 * ZERO_RELEASE_TAG_ROOT points it at another checkout (its tests).
 */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ROOT = process.env.ZERO_RELEASE_TAG_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GRADLE = 'android/app/build.gradle';
const PBX = 'ios/zero.xcodeproj/project.pbxproj';

const fail = message => {
  console.error(`release-tag: ${message}`);
  process.exit(1);
};

const read = relative => {
  try {
    return fs.readFileSync(path.join(ROOT, relative), 'utf8');
  } catch {
    return fail(`${relative} could not be read.`);
  }
};

/** git's output for a command that must work, or null when git says no. */
const git = (...args) => {
  const result = spawnSync('git', ['-C', ROOT, ...args], {encoding: 'utf8'});
  return result.status === 0 ? result.stdout.trim() : null;
};

const versionCode = (gradle, where) => {
  const match = gradle.match(/^\s*versionCode\s+(\d+)\s*$/m);
  return match ? Number(match[1]) : fail(`no versionCode in ${where}.`);
};

const {version} = JSON.parse(read('package.json'));
if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
  fail(`package.json's version is not x.y.z (${JSON.stringify(version)}).`);
}
const build = versionCode(read(GRADLE), GRADLE);
const iosBuilds = [...new Set([...read(PBX).matchAll(/CURRENT_PROJECT_VERSION\s*=\s*(\d+);/g)].map(m => Number(m[1])))];
if (iosBuilds.length !== 1 || iosBuilds[0] !== build) {
  fail(
    `${GRADLE} (versionCode ${build}) and ${PBX} (CURRENT_PROJECT_VERSION ${iosBuilds.join(', ') || 'missing'}) do not agree on the build number.`,
  );
}

const head = git('rev-parse', '--verify', '--quiet', 'HEAD^{commit}');
if (head === null) {
  fail(`${ROOT} is not a git checkout with a commit.`);
}
const plain = `v${version}`;
const first = git('rev-parse', '--verify', '--quiet', `refs/tags/${plain}^{commit}`);
if (first === null || first === head) {
  console.log(plain);
} else {
  const firstGradle = git('show', `${first}:${GRADLE}`);
  if (firstGradle === null) {
    fail(`${GRADLE} could not be read at ${plain} (${first}).`);
  }
  const firstBuild = versionCode(firstGradle, `${GRADLE} at ${plain}`);
  if (build <= firstBuild) {
    fail(
      `${plain} is already the tag of build ${firstBuild} (${first}). This commit is another one and its build number is ${build}: a later build of ${version} needs a higher build number (bun run version:set --build) and then its own tag, ${plain}-b<build>. The tag ${plain} never moves.`,
    );
  }
  console.log(`${plain}-b${build}`);
}
