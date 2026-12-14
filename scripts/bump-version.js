#!/usr/bin/env node

/**
 * Bumps the app version across package.json, Android, and iOS.
 *
 * Usage: bun run version:set 2.7.1 [--dry-run]
 *        bun run version:set --build [--dry-run]
 *
 * `--build` makes the next build of the same version (launch item C-09; each
 * store upload needs a new build number): the version string stays, the build
 * number goes up by one on Android and in every iOS target.
 *
 * - Sets the version string in package.json, src/platform/getVersion.ts
 *   (what the app reads; importing package.json bundled the whole file),
 *   build.gradle, and project.pbxproj
 * - Increments the build number (versionCode / CURRENT_PROJECT_VERSION) once,
 *   the same on both platforms (the higher of the two, plus one)
 *
 * Refuses (M25, v2.7.1): a version that is not `x.y` / `x.y.z`, one that is
 * not higher than the current one (re-running used to increment versionCode
 * twice), and a dirty working tree (release numbers must come from a known
 * state). `--dry-run` prints the plan and writes nothing.
 */

const fs = require('fs');
const path = require('path');
const {execFileSync} = require('child_process');

const VERSION_RE = /^\d+\.\d+(\.\d+)?$/;

/** -1, 0 or 1; missing parts count as 0, so 2.7 === 2.7.0. */
const compareVersions = (a, b) => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) {
      return d < 0 ? -1 : 1;
    }
  }
  return 0;
};

/** The edits for one bump, or an `error`. Pure: reads and writes nothing. */
const APP_VERSION_RE = /const APP_VERSION = '[^']*';/;

const planBump = ({version, build = false, pkgVersion, gradle, pbx, appVersionSource}) => {
  if (build) {
    if (version !== undefined) {
      return {error: 'give a version or --build, not both'};
    }
    // The next build of the version every file already names.
    const named = [
      (gradle.match(/versionName\s+"([^"]*)"/) || [])[1],
      (appVersionSource.match(/const APP_VERSION = '([^']*)';/) || [])[1],
      ...[...pbx.matchAll(/MARKETING_VERSION\s*=\s*([^;]+);/g)].map(m => m[1]),
    ];
    if (named.length < 3 || named.some(name => name !== pkgVersion)) {
      return {error: `the files do not agree on the version ${pkgVersion} (${named.join(', ')})`};
    }
    version = pkgVersion;
  } else {
    if (!VERSION_RE.test(version || '')) {
      return {error: `"${version}" is not a version (expected x.y or x.y.z)`};
    }
    if (compareVersions(version, pkgVersion) <= 0) {
      return {error: `${version} is not higher than the current ${pkgVersion}`};
    }
  }
  const codeMatch = gradle.match(/versionCode\s+(\d+)/);
  const buildMatch = pbx.match(/CURRENT_PROJECT_VERSION\s*=\s*(\d+)/);
  if (!codeMatch || !buildMatch || !/versionName\s+"[^"]*"/.test(gradle) || !/MARKETING_VERSION\s*=/.test(pbx)) {
    return {error: 'versionCode, versionName, CURRENT_PROJECT_VERSION or MARKETING_VERSION not found'};
  }
  if (!APP_VERSION_RE.test(appVersionSource)) {
    return {error: "src/platform/getVersion.ts has no `const APP_VERSION = '…';`"};
  }
  // Every iOS target gets the same new build number; refuse if they disagree now.
  const builds = new Set([...pbx.matchAll(/CURRENT_PROJECT_VERSION\s*=\s*(\d+);/g)].map(m => m[1]));
  if (builds.size > 1) {
    return {error: `the iOS targets disagree on CURRENT_PROJECT_VERSION (${[...builds].join(', ')})`};
  }
  const oldCode = Number(codeMatch[1]);
  const oldBuild = Number(buildMatch[1]);
  // One number for both stores.
  const newNumber = Math.max(oldCode, oldBuild) + 1;
  return {
    oldCode,
    newCode: newNumber,
    oldBuild,
    newBuild: newNumber,
    gradle: gradle
      .replace(/versionCode\s+\d+/, `versionCode ${newNumber}`)
      .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`),
    pbx: pbx
      .replace(/MARKETING_VERSION\s*=\s*[^;]+;/g, `MARKETING_VERSION = ${version};`)
      .replace(/CURRENT_PROJECT_VERSION\s*=\s*\d+;/g, `CURRENT_PROJECT_VERSION = ${newNumber};`),
    appVersionSource: appVersionSource.replace(APP_VERSION_RE, `const APP_VERSION = '${version}';`),
  };
};

const main = () => {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const build = args.includes('--build');
  const unknown = args.filter(a => a.startsWith('--') && a !== '--dry-run' && a !== '--build');
  if (unknown.length > 0) {
    console.error(
      `Refusing: unknown option ${unknown.join(' ')}. Usage: bun run version:set <x.y.z> | --build [--dry-run]`,
    );
    process.exit(1);
  }
  const version = args.find(a => !a.startsWith('--'));
  const root = path.resolve(__dirname, '..');

  if (!dryRun) {
    const dirty = execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim();
    if (dirty) {
      console.error('Refusing: the working tree has uncommitted changes. Commit or stash first, or use --dry-run.');
      process.exit(1);
    }
  }

  const pkgPath = path.join(root, 'package.json');
  const gradlePath = path.join(root, 'android/app/build.gradle');
  const pbxPath = path.join(root, 'ios/zero.xcodeproj/project.pbxproj');
  const appVersionPath = path.join(root, 'src/platform/getVersion.ts');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const plan = planBump({
    version,
    build,
    pkgVersion: pkg.version,
    gradle: fs.readFileSync(gradlePath, 'utf8'),
    pbx: fs.readFileSync(pbxPath, 'utf8'),
    appVersionSource: fs.readFileSync(appVersionPath, 'utf8'),
  });
  if (plan.error) {
    console.error(`Refusing: ${plan.error}. Usage: bun run version:set <x.y.z> | --build [--dry-run]`);
    process.exit(1);
  }

  const next = build ? pkg.version : version;
  console.log(
    build
      ? `package.json and getVersion.ts: ${next} (unchanged, next build)`
      : `package.json and getVersion.ts: ${pkg.version} → ${next}`,
  );
  console.log(`Android: versionName "${next}", versionCode ${plan.oldCode} → ${plan.newCode}`);
  console.log(`iOS: MARKETING_VERSION ${next}, CURRENT_PROJECT_VERSION ${plan.oldBuild} → ${plan.newBuild}`);
  if (dryRun) {
    console.log('\n--dry-run: nothing written.');
    return;
  }
  if (!build) {
    pkg.version = next;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
    fs.writeFileSync(appVersionPath, plan.appVersionSource, 'utf8');
  }
  fs.writeFileSync(gradlePath, plan.gradle, 'utf8');
  fs.writeFileSync(pbxPath, plan.pbx, 'utf8');
  console.log('\nDone!');
};

if (require.main === module) {
  main();
}

module.exports = {planBump, compareVersions};
