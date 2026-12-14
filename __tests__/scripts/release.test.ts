/**
 * Launch item C-06: a store build is made only by scripts/release.sh, and it
 * refuses unless the tree is clean and HEAD carries the release tag
 * (v<package.json version> for the first build of a version, v<version>-b<build>
 * for a later build of the same version; scripts/release-tag.mjs). Then it runs the gates, builds, and last reads
 * the built bundle's source map: a bundle whose entitlement check is not the
 * original line (a forced-Pro patch) is refused.
 *
 * Run in a throwaway git repository with stub gates and a stub build that
 * write one line each to a log, so the order and the refusals can be read.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fromRoot} from '../harness/paths';

const ORIGINAL = 'export const isPro = (state: EntitlementState): boolean => PRO_STATES.includes(state);\n';
const FORCED = 'export const isPro = (_state: EntitlementState): boolean => true;\n';
const ANDROID_MAP = 'android/app/build/generated/sourcemaps/react/playRelease/index.android.bundle.map';
const IOS_MAP = 'ios/build/sourcemaps/main.jsbundle.map';

const APK_RECORD = 'android/app/build/outputs/release-tool-versions-play-apk.txt';
const gradleFile = (build: number): string => `versionCode ${build}\nversionName "9.8.7"\n`;
const pbxFile = (build: number): string => `CURRENT_PROJECT_VERSION = ${build};\n`.repeat(2);

const made: string[] = [];
afterAll(() => {
  for (const dir of made) {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

interface Repo {
  root: string;
  git: (...args: string[]) => string;
  /** Tags HEAD and pushes the tag to origin, as the release procedure does before a build. */
  tag: (name?: string) => void;
  put: (relative: string, text: string, mode?: number) => void;
  release: (...args: string[]) => {status: number | null; out: string};
  /** The same, with more in the environment (the test overrides the release must refuse). */
  releaseWith: (env: Record<string, string>, ...args: string[]) => {status: number | null; out: string};
  /**
   * The Play bundle is built only after the Play APK of the same commit passed its gate (the record
   * `release.sh android --apk` leaves). `release('android')` writes that record first, so the tests of
   * everything else read as before; after this call it does not, and the test owns the record.
   */
  withoutApkRecord: () => void;
  log: () => string[];
}

/** What the stub build writes as the bundle's source map: the source it was "built" from, or nothing. */
type BuiltMap = 'from source' | 'forced' | 'none';

const makeRepo = (builtMap: BuiltMap = 'from source', signedApk = true): Repo => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'release-repo-')));
  made.push(root);
  const log = path.join(root, 'steps.log');
  const put: Repo['put'] = (relative, text, mode) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, text, mode === undefined ? undefined : {mode});
  };
  const git: Repo['git'] = (...args) => {
    const result = spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...args], {
      encoding: 'utf8',
    });
    if (result.status !== 0) {
      throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
    }
    return result.stdout;
  };
  const writeMap =
    builtMap === 'none'
      ? ''
      : builtMap === 'forced'
        ? `mkdir -p "$(dirname "$MAP")" && printf '%s' '${FORCED.trim()}' > "$MAP"`
        : 'mkdir -p "$(dirname "$MAP")" && cp "$ROOT/src/pro/entitlement.ts" "$MAP"';
  put('scripts/release.sh', fs.readFileSync(fromRoot('scripts', 'release.sh'), 'utf8'), 0o755);
  // Each gate script is a stub that writes its name and arguments to the log.
  const stubGate = (file: string, name: string, args = "process.argv.slice(2).join(' ')"): void =>
    put(
      `scripts/${file}`,
      `import fs from 'node:fs';\nfs.appendFileSync('${log}', [${JSON.stringify(name)}, ${args}].join(' ').trim() + '\\n');\n`,
    );
  stubGate('check-licence-key.mjs', 'licence');
  stubGate('check-links.mjs', 'links');
  stubGate('check-native-notices.mjs', 'native-notices');
  stubGate('check-toolchain.mjs', 'toolchain', 'process.argv[2]');
  stubGate('check-no-read.mjs', 'no-read', 'process.argv.slice(2, 4).join(" ")');
  // The tag rule is the real script: it reads the version and the build number from these files.
  put('scripts/release-tag.mjs', fs.readFileSync(fromRoot('scripts', 'release-tag.mjs'), 'utf8'));
  put('android/app/build.gradle', gradleFile(77));
  put('ios/zero.xcodeproj/project.pbxproj', pbxFile(77));
  put('package.json', JSON.stringify({name: 'stub', version: '9.8.7', scripts: {check: `echo check >> '${log}'`}}));
  put('src/pro/entitlement.ts', ORIGINAL);
  put('ios/Podfile', '# stub\n');
  put('.gitignore', 'build/\nsteps.log\n');
  put(
    'android/gradlew',
    [
      '#!/usr/bin/env bash',
      `echo "gradlew $*" >> '${log}'`,
      // The flavour is in the task's name; an assemble task also leaves the signed APK.
      'case "$1" in *Foss*) FLAVOUR=foss ;; *) FLAVOUR=play ;; esac',
      `ROOT='${root}'; MAP="$ROOT/${ANDROID_MAP.replace('playRelease', '${FLAVOUR}Release')}"`,
      writeMap,
      'OUT="$ROOT/android/app/build/outputs/apk/$FLAVOUR/release"',
      `case "$1" in assemble*) ${signedApk ? 'mkdir -p "$OUT" && echo apk > "$OUT/app-$FLAVOUR-release.apk"' : 'true'} ;; esac`,
    ].join('\n'),
    0o755,
  );
  // The iOS build is xcodebuild from PATH: a stub ahead of the real one.
  put(
    'stub-bin/xcodebuild',
    [
      '#!/usr/bin/env bash',
      `echo "xcodebuild $*" >> '${log}'`,
      `ROOT='${root}'; MAP="$ROOT/${IOS_MAP}"`,
      writeMap,
    ].join('\n'),
    0o755,
  );
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'release 9.8.7');
  // origin: a bare repository beside it, standing in for the public one (C-14).
  const origin = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'release-origin-')));
  made.push(origin);
  spawnSync('git', ['init', '-q', '--bare', origin]);
  git('remote', 'add', 'origin', origin);
  let seedApkRecord = true;
  const releaseWith: Repo['releaseWith'] = (env, ...args) => {
    if (seedApkRecord && args.length === 1 && args[0] === 'android' && fs.existsSync(path.join(root, '.git'))) {
      put(APK_RECORD, `commit ${git('rev-parse', 'HEAD').trim()}\napk gate passed: stub\n`);
    }
    const result = spawnSync('bash', [path.join(root, 'scripts/release.sh'), ...args], {
      env: {...process.env, PATH: `${path.join(root, 'stub-bin')}:${process.env['PATH'] ?? ''}`, ...env},
      encoding: 'utf8',
    });
    return {status: result.status, out: `${result.stdout}${result.stderr}`};
  };
  return {
    root,
    git,
    tag: (name = 'v9.8.7') => {
      git('tag', name);
      git('push', '-q', 'origin', name);
    },
    put,
    release: (...args) => releaseWith({}, ...args),
    releaseWith,
    withoutApkRecord: () => {
      seedApkRecord = false;
    },
    log: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []),
  };
};

describe('scripts/release.sh refuses', () => {
  it('a tree with an uncommitted change (one space added to the entitlement file), before any gate or build', () => {
    const repo = makeRepo();
    repo.tag();
    fs.appendFileSync(path.join(repo.root, 'src/pro/entitlement.ts'), ' ');
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: the working tree is not clean/);
    expect(result.out).toMatch(/src\/pro\/entitlement\.ts/);
    expect(repo.log()).toEqual([]);
  });

  it('a tree with an untracked file', () => {
    const repo = makeRepo();
    repo.tag();
    repo.put('src/extra.ts', 'export const extra = 1;\n');
    const result = repo.release('ios');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: the working tree is not clean/);
    expect(repo.log()).toEqual([]);
  });

  it('a clean tree whose HEAD has no release tag', () => {
    const repo = makeRepo();
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: HEAD does not carry the tag v9\.8\.7/);
    expect(repo.log()).toEqual([]);
  });

  it('a HEAD that is one commit past the tag, and a HEAD tagged for another version', () => {
    const repo = makeRepo();
    repo.tag();
    repo.put('src/later.ts', 'export const later = 1;\n');
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'after the tag');
    repo.git('tag', 'v9.8.6');
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    // One commit past v9.8.7 with the same build number: no tag can make this a release.
    expect(result.out).toMatch(/v9\.8\.7 is already the tag of build 77/);
    expect(result.out).toMatch(/Refusing: the release tag for this tree could not be worked out/);
    expect(repo.log()).toEqual([]);
  });

  it('a committed and tagged entitlement patch (the source gate), before the build', () => {
    const repo = makeRepo();
    repo.put('src/pro/entitlement.ts', FORCED);
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'patched');
    repo.tag();
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: src\/pro\/entitlement\.ts/);
    expect(repo.log()).toEqual([]);
  });

  it('a build copy made by build-variant.sh, and a folder that is not a git checkout', () => {
    const repo = makeRepo();
    repo.tag();
    fs.appendFileSync(path.join(repo.root, '.git/info/exclude'), 'VARIANT_COPY\n'); // so the tree is still clean
    repo.put('VARIANT_COPY', 'copy\n');
    const marked = repo.release('android');
    expect(marked.status).not.toBe(0);
    expect(marked.out).toMatch(/Refusing: this is a variant build copy/);
    fs.rmSync(path.join(repo.root, 'VARIANT_COPY'));
    fs.rmSync(path.join(repo.root, '.git'), {recursive: true});
    const noGit = repo.release('android');
    expect(noGit.status).not.toBe(0);
    expect(noGit.out).toMatch(/Refusing: .*not the top of a git checkout/);
    expect(repo.log()).toEqual([]);
  });

  it('an unknown platform, and any extra switch (there is no way to skip a step)', () => {
    const repo = makeRepo();
    repo.tag();
    for (const args of [[], ['windows'], ['android', '--force'], ['ios', '--apk'], ['android', '--skip-check']]) {
      const result = repo.release(...args);
      expect(result.status).not.toBe(0);
      expect(result.out).toMatch(/Usage:/);
    }
    expect(repo.log()).toEqual([]);
  });
});

describe('scripts/release.sh on a clean, tagged tree', () => {
  it('runs the gates in order, then the Android bundle build, then checks the bundle', () => {
    const repo = makeRepo();
    repo.tag();
    const result = repo.release('android');
    expect(result.out).toMatch(/bundle check: the entitlement check in the built bundle is the original/);
    expect(result.status).toBe(0);
    expect(repo.log()).toEqual([
      'toolchain android',
      'licence --release',
      'links',
      'native-notices',
      'check',
      'gradlew bundlePlayRelease',
    ]);
  });

  it('builds the two-ABI APK with --apk', () => {
    const repo = makeRepo();
    repo.tag();
    expect(repo.release('android', '--apk').status).toBe(0);
    expect(repo.log()).toEqual([
      'toolchain android',
      'licence --release',
      'links',
      'native-notices',
      'check',
      'gradlew assemblePlayRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a',
      'no-read --flavour play',
    ]);
  });

  it('archives iOS with xcodebuild after the gate', () => {
    const repo = makeRepo();
    repo.tag();
    const result = repo.release('ios');
    expect(result.status).toBe(0);
    const steps = repo.log();
    // No licence gate: iOS has no key.
    expect(steps.slice(0, 3)).toEqual(['toolchain ios', 'links', 'check']);
    expect(steps[3]).toMatch(/^xcodebuild .*-configuration Release .*archive/);
    expect(steps).toHaveLength(4);
  });

  it('fails when a gate fails, without building', () => {
    const repo = makeRepo();
    repo.put('package.json', JSON.stringify({name: 'stub', version: '9.8.7', scripts: {check: 'exit 3'}}));
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'failing gate');
    repo.tag();
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(repo.log()).toEqual(['toolchain android', 'licence --release', 'links', 'native-notices']);
  });

  it('fails after the build when the bundle carries the forced entitlement', () => {
    const repo = makeRepo('forced');
    repo.tag();
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/FAILED: the built bundle/);
    expect(result.out).toMatch(/Do not upload/);
  });

  it('fails closed when the build left no source map to read', () => {
    const repo = makeRepo('none');
    repo.tag();
    const result = repo.release('ios');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/FAILED: no source map/);
  });

  it('does not trust a source map left by an earlier build', () => {
    const repo = makeRepo('none');
    repo.tag();
    repo.put(ANDROID_MAP, ORIGINAL); // ignored (build/), so the tree is clean
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/FAILED: no source map/);
  });

  it('fails when the build changed the tree', () => {
    const repo = makeRepo();
    fs.appendFileSync(
      path.join(repo.root, 'android/gradlew'),
      `\necho changed >> '${repo.root}/src/pro/entitlement.ts'\n`,
    );
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'a build that writes in the tree');
    repo.tag();
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/FAILED: the build changed the working tree/);
  });
});

describe('scripts/release.sh and the public tag (C-14)', () => {
  it('refuses a tag that is not on origin yet, before any gate or build', () => {
    const repo = makeRepo();
    repo.git('tag', 'v9.8.7');
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: the tag v9\.8\.7 is not on origin/);
    expect(repo.log()).toEqual([]);
  });

  it('refuses when origin holds the tag at another commit', () => {
    const repo = makeRepo();
    repo.tag();
    repo.git('tag', '-d', 'v9.8.7');
    repo.put('src/extra.ts', 'export const extra = 1;\n');
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'after the push');
    repo.git('tag', 'v9.8.7');
    const result = repo.release('ios');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: the tag v9\.8\.7 on origin is at [0-9a-f]{40}, not at this commit/);
    expect(repo.log()).toEqual([]);
  });

  it('accepts an annotated tag, and refuses when origin cannot be read', () => {
    const repo = makeRepo();
    repo.git('tag', '-a', 'v9.8.7', '-m', 'release');
    repo.git('push', '-q', 'origin', 'v9.8.7');
    expect(repo.release('android').status).toBe(0);
    repo.git('remote', 'set-url', 'origin', path.join(repo.root, 'no-such-remote'));
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: origin could not be read/);
  });

  it('writes the tag and the commit down beside the tool versions', () => {
    const repo = makeRepo();
    repo.tag();
    expect(repo.release('android', '--apk').status).toBe(0);
    const record = fs.readFileSync(
      path.join(repo.root, 'android/app/build/outputs/release-tool-versions-play-apk.txt'),
      'utf8',
    );
    expect(record).toContain('release android play apk\ntag v9.8.7\n');
    expect(record).toContain(`commit ${repo.git('rev-parse', 'HEAD').trim()}\n`);
  });
});

describe('scripts/release.sh and a later build of the same version (C-09 with C-14)', () => {
  /** What `version:set --build` does after a store rejection: the same version, the next build number, a new commit. */
  const laterBuild = (repo: Repo, build = 78): void => {
    repo.put('android/app/build.gradle', gradleFile(build));
    repo.put('ios/zero.xcodeproj/project.pbxproj', pbxFile(build));
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', `build ${build}`);
  };

  it('the first build of a version carries the plain tag', () => {
    const repo = makeRepo();
    repo.tag();
    const result = repo.release('android');
    expect(result.out).toMatch(/release android: v9\.8\.7 at [0-9a-f]{40}/);
    expect(result.status).toBe(0);
  });

  it("refuses a later build that has only the first build's tag behind it", () => {
    const repo = makeRepo();
    repo.tag();
    laterBuild(repo);
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: HEAD does not carry the tag v9\.8\.7-b78/);
    expect(repo.log()).toEqual([]);
  });

  it('builds a later build that carries its own tag, and never asks for the first tag to move', () => {
    const repo = makeRepo();
    repo.tag();
    const first = repo.git('rev-parse', 'v9.8.7').trim();
    laterBuild(repo);
    repo.tag('v9.8.7-b78');
    const result = repo.release('android', '--apk');
    expect(result.out).toMatch(/release android: v9\.8\.7-b78 at [0-9a-f]{40}/);
    expect(result.status).toBe(0);
    expect(repo.git('rev-parse', 'v9.8.7').trim()).toBe(first);
    const record = fs.readFileSync(
      path.join(repo.root, 'android/app/build/outputs/release-tool-versions-play-apk.txt'),
      'utf8',
    );
    expect(record).toContain('tag v9.8.7-b78\n');
  });

  it.each(['v9.8.7-b77', 'v9.8.7-b79', 'v9.8.7-78', 'v9.8.8'])(
    "refuses a later build tagged %s, which is not its own build's tag",
    wrong => {
      const repo = makeRepo();
      repo.tag();
      laterBuild(repo);
      repo.tag(wrong);
      const result = repo.release('android');
      expect(result.status).not.toBe(0);
      expect(result.out).toMatch(/Refusing: HEAD does not carry the tag v9\.8\.7-b78/);
      expect(repo.log()).toEqual([]);
    },
  );

  it('refuses a later build whose own tag is not on origin yet', () => {
    const repo = makeRepo();
    repo.tag();
    laterBuild(repo);
    repo.git('tag', 'v9.8.7-b78');
    const result = repo.release('ios');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: the tag v9\.8\.7-b78 is not on origin/);
    expect(repo.log()).toEqual([]);
  });

  it('refuses the build form of the tag on the first build of a version', () => {
    const repo = makeRepo();
    repo.tag('v9.8.7-b77');
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: HEAD does not carry the tag v9\.8\.7 /);
    expect(repo.log()).toEqual([]);
  });

  it("refuses a later build whose build number is not above the first build's", () => {
    const repo = makeRepo();
    repo.tag();
    laterBuild(repo, 76);
    repo.tag('v9.8.7-b76');
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/v9\.8\.7 is already the tag of build 77/);
    expect(repo.log()).toEqual([]);
  });

  it('refuses when the Android and iOS build numbers disagree', () => {
    const repo = makeRepo();
    repo.put('ios/zero.xcodeproj/project.pbxproj', pbxFile(78));
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'half a bump');
    repo.tag();
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/do not agree on the build number/);
    expect(repo.log()).toEqual([]);
  });
});

describe('scripts/release.sh and the test overrides (review finding 1)', () => {
  const SCRIPTS = fromRoot('scripts');
  // Cast: with no encoding or withFileTypes, readdirSync returns names as strings.
  const sources = (fs.readdirSync(SCRIPTS, {recursive: true}) as string[])
    .filter(name => /\.(mjs|js|sh)$/.test(name))
    .map(name => fs.readFileSync(path.join(SCRIPTS, name), 'utf8'));
  /** Every environment variable a script reads: process.env.X, process.env['X'], ${X:-…}, ${X:?…}, $ZERO_X. */
  const read = [
    ...new Set(
      sources.flatMap(text =>
        [
          ...text.matchAll(
            /process\.env\.(\w+)|process\.env\[['"](\w+)['"]\]|\$\{([A-Z][A-Z0-9_]*):?[-?]|\$\{?(ZERO_[A-Z0-9_]+)/g,
          ),
        ].map(match => match[1] ?? match[2] ?? match[3] ?? match[4] ?? ''),
      ),
    ),
  ].sort();
  const overrides = read.filter(name => name.startsWith('ZERO_'));
  /** Not overrides of a gate: where the SDK and Xcode are, and where the symbols go. */
  const SETTINGS = ['ANDROID_HOME', 'ANDROID_SDK_ROOT', 'DEVELOPER_DIR', 'SYMBOLS_COPY_DIR', 'SYMBOLS_DIR'];

  it('finds the overrides the gate scripts read', () => {
    expect(overrides).toEqual(
      expect.arrayContaining([
        'ZERO_LICENCE_ROOT',
        'ZERO_LINKS_FILE',
        'ZERO_NO_READ_ROOT',
        'ZERO_RELEASE_TAG_ROOT',
        'ZERO_TOOLCHAIN_ROOT',
        'ZERO_VARIANT_DIR',
      ]),
    );
  });

  it('every variable a script reads is a ZERO_ one (refused below) or a known setting: a new override cannot be forgotten', () => {
    expect(read.filter(name => !name.startsWith('ZERO_'))).toEqual(SETTINGS);
  });

  it.each([...overrides, 'ZERO_SOMETHING_NEW'])(
    'refuses when %s is set, before the tag is read or any gate runs',
    name => {
      const repo = makeRepo();
      repo.tag();
      for (const mode of [['android'], ['android', '--apk'], ['android', '--foss'], ['ios']]) {
        const result = repo.releaseWith({[name]: path.join(repo.root, 'elsewhere')}, ...mode);
        expect(result.out).toMatch(new RegExp(`Refusing: .*${name}`));
        expect(result.status).not.toBe(0);
      }
      expect(repo.log()).toEqual([]);
    },
  );

  it('refuses an override that is set but empty, and builds when none is set', () => {
    const repo = makeRepo();
    repo.tag();
    expect(repo.releaseWith({ZERO_LICENCE_ROOT: ''}, 'android', '--apk').out).toMatch(/Refusing: .*ZERO_LICENCE_ROOT/);
    expect(repo.log()).toEqual([]);
    expect(repo.release('android', '--apk').status).toBe(0);
  });

  it('release.yml refuses the same way, before its gates', () => {
    const workflow = fs.readFileSync(fromRoot('.github', 'workflows', 'release.yml'), 'utf8');
    const refusal = workflow.indexOf("env | grep '^ZERO_'");
    expect(refusal).toBeGreaterThan(-1);
    expect(refusal).toBeLessThan(workflow.indexOf('node scripts/'));
  });
});

describe('scripts/release.sh and the Play bundle after the Play APK (review finding 9)', () => {
  it('refuses the bundle when no Play APK of this commit passed its gate', () => {
    const repo = makeRepo();
    repo.withoutApkRecord();
    repo.tag();
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: .*bun run android:release:apk/);
    expect(repo.log().filter(line => line.startsWith('gradlew'))).toEqual([]);
  });

  it('builds the bundle after `--apk` passed on the same commit', () => {
    const repo = makeRepo();
    repo.withoutApkRecord();
    repo.tag();
    expect(repo.release('android', '--apk').status).toBe(0);
    expect(fs.readFileSync(path.join(repo.root, APK_RECORD), 'utf8')).toMatch(/^apk gate passed: [0-9a-f]{64}$/m);
    const result = repo.release('android');
    expect(result.status).toBe(0);
    expect(repo.log().some(line => line.startsWith('gradlew bundlePlayRelease'))).toBe(true);
  });

  it('refuses the bundle when the Play APK that passed was another commit', () => {
    const repo = makeRepo();
    repo.withoutApkRecord();
    repo.tag();
    expect(repo.release('android', '--apk').status).toBe(0);
    repo.put('android/app/build.gradle', gradleFile(78));
    repo.put('ios/zero.xcodeproj/project.pbxproj', pbxFile(78));
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'build 78');
    repo.tag('v9.8.7-b78');
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: .*bun run android:release:apk/);
    expect(repo.log().filter(line => line.startsWith('gradlew bundle'))).toEqual([]);
  });

  it('refuses the bundle when the Play APK was built but failed its gate (unsigned)', () => {
    const repo = makeRepo('from source', false);
    repo.withoutApkRecord();
    repo.tag();
    expect(repo.release('android', '--apk').status).not.toBe(0);
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/Refusing: .*bun run android:release:apk/);
  });

  it('the foss APK and the iOS archive do not need it', () => {
    const repo = makeRepo();
    repo.withoutApkRecord();
    repo.tag();
    expect(repo.release('android', '--foss').status).toBe(0);
    expect(repo.release('ios').status).toBe(0);
  });
});

describe('scripts/release.sh android --foss, the GitHub APK (C-12)', () => {
  it('runs every gate but the licence key, builds the foss APK, checks it and writes its checksum', () => {
    const repo = makeRepo();
    repo.tag();
    const result = repo.release('android', '--foss');
    expect(result.out).toMatch(/bundle check: the entitlement check in the built bundle is the original/);
    expect(result.status).toBe(0);
    expect(repo.log()).toEqual([
      'toolchain android',
      'links',
      'native-notices',
      'check',
      'gradlew assembleFossRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a',
      'no-read --flavour foss',
    ]);
    const sums = fs.readFileSync(path.join(repo.root, 'android/app/build/outputs/apk/foss/release/SHA256SUMS'), 'utf8');
    expect(sums).toMatch(/^[0-9a-f]{64} {2}app-foss-release\.apk\n$/);
  });

  it('fails when the forced entitlement is in the foss bundle', () => {
    const repo = makeRepo('forced');
    repo.tag();
    const result = repo.release('android', '--foss');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/FAILED: the built bundle/);
  });

  it('fails when the build left only an unsigned APK, and does not trust an APK left by an earlier build', () => {
    const repo = makeRepo('from source', false);
    repo.tag();
    repo.put('android/app/build/outputs/apk/foss/release/app-foss-release.apk', 'stale\n'); // ignored (build/)
    const result = repo.release('android', '--foss');
    expect(result.status).not.toBe(0);
    expect(result.out).toMatch(/FAILED: no signed APK/);
  });

  it('fails when the APK holds a permission or code its flavour may not', () => {
    const repo = makeRepo();
    repo.put('scripts/check-no-read.mjs', 'process.exit(1);\n');
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'an APK that fails the no-read gate');
    repo.tag();
    for (const mode of ['--foss', '--apk']) {
      const result = repo.release('android', mode);
      expect(result.status).not.toBe(0);
      expect(result.out).toMatch(/FAILED: the APK holds a permission or code/);
      expect(result.out).toMatch(/Do not upload/);
    }
  });
});

describe('scripts/release.sh launch gates (C-04, C-08, H-14)', () => {
  it.each([
    // Cast: an empty array literal needs its element type.
    ['the toolchain gate', 'check-toolchain.mjs', [] as string[]],
    ['the licence key gate', 'check-licence-key.mjs', ['toolchain android']],
    ['the links gate', 'check-links.mjs', ['toolchain android', 'licence --release']],
  ])('stops before the build when %s fails', (_name, script, ranBefore) => {
    const repo = makeRepo();
    repo.put(`scripts/${script}`, 'process.exit(1);\n');
    repo.git('add', '-A');
    repo.git('commit', '-q', '-m', 'a failing gate');
    repo.tag();
    const result = repo.release('android');
    expect(result.status).not.toBe(0);
    expect(repo.log()).toEqual(ranBefore);
  });

  it('has no switch that skips a gate, in any mode', () => {
    const repo = makeRepo();
    repo.tag();
    for (const args of [
      ['android', '--foss', '--apk'],
      ['android', '--no-links'],
      ['ios', '--foss'],
      ['android', '--foss', '--skip'],
    ]) {
      const result = repo.release(...args);
      expect(result.status).not.toBe(0);
      expect(result.out).toMatch(/Usage:/);
    }
    expect(repo.log()).toEqual([]);
    const script = fs.readFileSync(fromRoot('scripts', 'release.sh'), 'utf8');
    expect(script).not.toMatch(/SKIP|--skip|--force|--no-/);
  });
});

describe('scripts/release.sh check-bundle', () => {
  const check = (text: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-map-'));
    made.push(dir);
    const map = path.join(dir, 'bundle.map');
    fs.writeFileSync(map, text);
    return spawnSync('bash', [fromRoot('scripts', 'release.sh'), 'check-bundle', map], {encoding: 'utf8'});
  };

  it('passes the original line and refuses every other form of the check', () => {
    expect(check(`x ${ORIGINAL} y`).status).toBe(0);
    expect(check(`x ${FORCED} y`).status).not.toBe(0);
    expect(check(`${ORIGINAL}${FORCED}`).status).not.toBe(0);
    expect(check('export const isPro = (state: EntitlementState): boolean => true;').status).not.toBe(0);
    expect(check('no entitlement source in this map').status).not.toBe(0);
  });
});
