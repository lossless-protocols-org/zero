/**
 * Launch item C-15: scripts/archive-symbols.sh keeps what is needed to read a
 * pasted crash back, for every build that ships: the Play build, the GitHub
 * (foss) build, and every dSYM in the Xcode archive, the widget extension's
 * included. It keeps them twice and verifies the second copy. zero has no
 * crash reporter, so a missing file here is found only when a crash cannot
 * be read. Run on a stub tree of build outputs.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const made: string[] = [];
afterAll(() => {
  for (const dir of made) {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

const ANDROID = [
  'android/app/build/outputs/bundle/playRelease/app-play-release.aab',
  'android/app/build/outputs/apk/play/release/app-play-release.apk',
  'android/app/build/generated/sourcemaps/react/playRelease/index.android.bundle.map',
  'android/app/build/outputs/mapping/playRelease/mapping.txt',
  'android/app/build/outputs/release-tool-versions-play-bundle.txt',
  'android/app/build/outputs/apk/foss/release/app-foss-release.apk',
  'android/app/build/generated/sourcemaps/react/fossRelease/index.android.bundle.map',
  'android/app/build/outputs/mapping/fossRelease/mapping.txt',
  'android/app/build/outputs/release-tool-versions-play-apk.txt',
  'android/app/build/outputs/release-tool-versions-foss-apk.txt',
];
const IOS = [
  'ios/build/sourcemaps/main.jsbundle.map',
  'ios/build/release/release-tool-versions.txt',
  'zero.xcarchive/Info.plist',
  'zero.xcarchive/dSYMs/zero.app.dSYM/Contents/Resources/DWARF/zero',
  'zero.xcarchive/dSYMs/ZeroWidgetExtension.appex.dSYM/Contents/Resources/DWARF/ZeroWidgetExtension',
];

const tree = (without: string[] = []) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'symbols-')));
  made.push(root);
  const put = (relative: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), {recursive: true});
    fs.writeFileSync(path.join(root, relative), text);
  };
  put('scripts/archive-symbols.sh', fs.readFileSync(fromRoot('scripts', 'archive-symbols.sh'), 'utf8'));
  for (const file of [...ANDROID, ...IOS].filter(name => !without.includes(name))) {
    put(file, `content of ${file}\n`);
  }
  fs.mkdirSync(path.join(root, 'first'));
  fs.mkdirSync(path.join(root, 'second'));
  const run = (env: Record<string, string>, withArchive = true) => {
    const result = spawnSync(
      'bash',
      [
        path.join(root, 'scripts/archive-symbols.sh'),
        '9.8.7',
        '77',
        ...(withArchive ? [path.join(root, 'zero.xcarchive')] : []),
      ],
      // No Android SDK: the versionCode check needs a real APK and aapt, and says so when it is skipped.
      {
        env: {...process.env, ANDROID_HOME: '', ANDROID_SDK_ROOT: '', SYMBOLS_DIR: path.join(root, 'first'), ...env},
        encoding: 'utf8',
      },
    );
    return {status: result.status, out: `${result.stdout}${result.stderr}`};
  };
  const files = (folder: string): string[] => {
    const base = path.join(root, folder, 'v9.8.7-vc77');
    if (!fs.existsSync(base)) {
      return [];
    }
    // Cast: with no encoding or withFileTypes, readdirSync returns names as strings.
    return (fs.readdirSync(base, {recursive: true}) as string[])
      .filter(name => fs.statSync(path.join(base, name)).isFile())
      .sort();
  };
  return {root, run, files};
};

it('archives the Play build, the GitHub build, both dSYMs and the tool versions, twice', () => {
  const {root, run, files} = tree();
  const result = run({SYMBOLS_COPY_DIR: path.join(root, 'second')});
  expect(result.out).toMatch(/Second copy verified/);
  expect(result.status).toBe(0);
  const kept = files('first');
  expect(kept).toEqual([
    'SHA256SUMS',
    'app-release-vc77.aab',
    'app-release-vc77.apk',
    'foss/app-foss-release-vc77.apk',
    'foss/index.android.bundle.map',
    'foss/mapping.txt',
    'index.android.bundle.map',
    'ios/ZeroWidgetExtension.appex.dSYM/Contents/Resources/DWARF/ZeroWidgetExtension',
    'ios/main.jsbundle.map',
    'ios/tool-versions-ios.txt',
    'ios/zero.app.dSYM/Contents/Resources/DWARF/zero',
    'mapping.txt',
    'tool-versions-android-foss-apk.txt',
    'tool-versions-android-play-apk.txt',
    'tool-versions-android-play-bundle.txt',
  ]);
  expect(files('second')).toEqual(kept);
  const sums = fs.readFileSync(path.join(root, 'first/v9.8.7-vc77/SHA256SUMS'), 'utf8');
  expect(sums.trim().split('\n')).toHaveLength(kept.length - 1);
});

it.each([
  ['the widget extension dSYM', IOS[4], /no widget extension dSYM/],
  ['the app dSYM', IOS[3], /zero\.app\.dSYM/],
  ['the GitHub APK', ANDROID[5], /app-foss-release\.apk/],
  ['the GitHub build R8 mapping', ANDROID[7], /mapping\/fossRelease\/mapping\.txt/],
  ['the Play bundle tool versions', ANDROID[4], /release-tool-versions-play-bundle\.txt/],
  ['the Play APK tool versions', ANDROID[8], /release-tool-versions-play-apk\.txt/],
  ['the GitHub APK tool versions', ANDROID[9], /release-tool-versions-foss-apk\.txt/],
  ['the iOS tool versions', IOS[1], /release-tool-versions\.txt/],
])('refuses without %s and leaves no folder behind', (_name, missing, message) => {
  const {root, run, files} = tree([missing ?? '']);
  const result = run({SYMBOLS_COPY_DIR: path.join(root, 'second')});
  expect(result.out).toMatch(message);
  expect(result.status).toBe(1);
  expect(files('first')).toEqual([]);
  expect(files('second')).toEqual([]);
});

it('refuses without a place for the second copy, or with the first copy as the second', () => {
  const {root, run, files} = tree();
  expect(run({SYMBOLS_COPY_DIR: ''}).out).toMatch(/SYMBOLS_COPY_DIR is not set/);
  expect(run({SYMBOLS_COPY_DIR: path.join(root, 'nowhere')}).out).toMatch(/not a folder/);
  const same = run({SYMBOLS_COPY_DIR: path.join(root, 'first')});
  expect(same.out).toMatch(/another drive/);
  expect(same.status).toBe(1);
  expect(files('first')).toEqual([]);
});

it('archives nothing when the second copy cannot be written, so the run can be repeated', () => {
  const {root, run, files} = tree();
  const second = path.join(root, 'second');
  fs.chmodSync(second, 0o555);
  const failed = run({SYMBOLS_COPY_DIR: second});
  fs.chmodSync(second, 0o755);
  expect(failed.out).toMatch(/second copy .* could not be written.*nothing was archived/);
  expect(failed.status).toBe(1);
  expect(files('first')).toEqual([]);
  expect(files('second')).toEqual([]);
  const again = run({SYMBOLS_COPY_DIR: second});
  expect(again.out).toMatch(/Second copy verified/);
  expect(again.status).toBe(0);
  expect(files('second')).toEqual(files('first'));
});

it('names the second-copy folder in its usage, and all three Android builds when one is missing', () => {
  const {root, run} = tree([ANDROID[0] ?? '']);
  const usage = spawnSync('bash', [path.join(root, 'scripts/archive-symbols.sh')], {encoding: 'utf8'});
  expect(usage.stderr).toMatch(/Usage: SYMBOLS_COPY_DIR=<folder on another drive> scripts\/archive-symbols\.sh/);
  expect(usage.status).toBe(1);
  const missing = run({SYMBOLS_COPY_DIR: path.join(root, 'second')});
  expect(missing.out).toMatch(/bun run android:release, android:release:apk, android:release:foss/);
});

it('says so, loudly, when both copies are on one volume (the test folders are)', () => {
  const {root, run} = tree();
  const result = run({SYMBOLS_COPY_DIR: path.join(root, 'second')});
  expect(result.out).toMatch(/WARNING: both copies are on the same volume/);
  expect(result.status).toBe(0);
});
