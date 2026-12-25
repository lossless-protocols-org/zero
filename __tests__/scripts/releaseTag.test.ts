/**
 * The release tag rule (launch items C-09 and C-14), scripts/release-tag.mjs:
 * every store build has its own tag, and a published tag never moves.
 *
 *   v<version>            the first build of a version (v2.7.1, v2.8.0, v3.0.0)
 *   v<version>-b<build>   a later build of the same version (v3.0.0-b41)
 *
 * The script prints the one tag the commit being built must carry.
 * scripts/release.sh and .github/workflows/release.yml both ask it, so the
 * two cannot disagree. Run here in throwaway git repositories.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fromRoot} from '../harness/paths';

const made: string[] = [];
afterAll(() => {
  for (const dir of made) {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

const makeTree = () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'release-tag-')));
  made.push(root);
  const put = (relative: string, text: string): void => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), {recursive: true});
    fs.writeFileSync(path.join(root, relative), text);
  };
  const git = (...args: string[]): string => {
    const result = spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...args], {
      encoding: 'utf8',
    });
    if (result.status !== 0) {
      throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
    }
    return result.stdout;
  };
  const build = (number: number, version = '9.8.7'): void => {
    put('package.json', JSON.stringify({version}));
    put('android/app/build.gradle', `        versionCode ${number}\n        versionName "${version}"\n`);
    put('ios/zero.xcodeproj/project.pbxproj', `\t\t\t\tCURRENT_PROJECT_VERSION = ${number};\n`.repeat(4));
    git('add', '-A');
    git('commit', '-q', '-m', `${version} build ${number}`);
  };
  const ask = () => {
    const result = spawnSync('node', [fromRoot('scripts', 'release-tag.mjs')], {
      env: {...process.env, ZERO_RELEASE_TAG_ROOT: root},
      encoding: 'utf8',
    });
    return {status: result.status, tag: result.stdout.trim(), err: result.stderr};
  };
  git('init', '-q');
  build(77);
  return {root, put, git, build, ask};
};

describe('scripts/release-tag.mjs', () => {
  it('names the plain tag for the first build of a version, before and after it is tagged', () => {
    const {git, ask} = makeTree();
    expect(ask()).toEqual({status: 0, tag: 'v9.8.7', err: ''});
    git('tag', 'v9.8.7');
    expect(ask()).toEqual({status: 0, tag: 'v9.8.7', err: ''});
  });

  it('names version plus build for a later build of the same version, with a light or an annotated first tag', () => {
    for (const annotated of [false, true]) {
      const {git, build, ask} = makeTree();
      git('tag', ...(annotated ? ['-a', '-m', 'release'] : []), 'v9.8.7');
      build(78);
      expect(ask()).toEqual({status: 0, tag: 'v9.8.7-b78', err: ''});
      git('tag', 'v9.8.7-b78');
      build(80);
      expect(ask().tag).toBe('v9.8.7-b80');
    }
  });

  it('goes back to the plain tag when the version changes', () => {
    const {git, build, ask} = makeTree();
    git('tag', 'v9.8.7');
    build(78);
    git('tag', 'v9.8.7-b78');
    build(79, '9.9.0');
    expect(ask().tag).toBe('v9.9.0');
  });

  it('refuses a commit past the first tag whose build number is not higher', () => {
    const {git, build, put, ask} = makeTree();
    git('tag', 'v9.8.7');
    put('note.txt', 'a fix\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'a fix, no bump');
    const same = ask();
    expect(same.status).toBe(1);
    expect(same.tag).toBe('');
    expect(same.err).toMatch(/v9\.8\.7 is already the tag of build 77/);
    build(76);
    expect(ask().status).toBe(1);
  });

  it('refuses when the platform files disagree on the build number, or it cannot be read', () => {
    const {put, ask} = makeTree();
    put('ios/zero.xcodeproj/project.pbxproj', 'CURRENT_PROJECT_VERSION = 77;\nCURRENT_PROJECT_VERSION = 78;\n');
    expect(ask().err).toMatch(/do not agree on the build number/);
    expect(ask().status).toBe(1);
    put('ios/zero.xcodeproj/project.pbxproj', 'CURRENT_PROJECT_VERSION = 77;\n');
    put('android/app/build.gradle', 'versionName "9.8.7"\n');
    expect(ask().err).toMatch(/versionCode/);
    expect(ask().status).toBe(1);
  });

  it('refuses outside a git checkout', () => {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'release-tag-bare-')));
    made.push(root);
    const result = spawnSync('node', [fromRoot('scripts', 'release-tag.mjs')], {
      env: {...process.env, ZERO_RELEASE_TAG_ROOT: root},
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
  });
});

describe('the release workflow and the release script ask the same rule', () => {
  const workflow = fs.readFileSync(fromRoot('.github', 'workflows', 'release.yml'), 'utf8');
  const script = fs.readFileSync(fromRoot('scripts', 'release.sh'), 'utf8');

  it('release.yml compares the pushed tag with what release-tag.mjs prints, with every tag fetched', () => {
    expect(workflow).toMatch(/fetch-depth: 0/);
    expect(workflow).toMatch(/test "\$GITHUB_REF_NAME" = "\$\(node scripts\/release-tag\.mjs\)"/);
    expect(workflow).not.toMatch(/"v\$version"/);
  });

  it('release.sh takes its tag from release-tag.mjs and from nowhere else', () => {
    expect(script).toMatch(/node scripts\/release-tag\.mjs/);
    expect(script).not.toMatch(/tag="v\$version"/);
  });
});
