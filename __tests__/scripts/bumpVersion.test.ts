/**
 * M25 (v2.7.1): the version bump refuses what used to corrupt release
 * numbers (a re-run incremented versionCode twice).
 */
import fs from 'node:fs';
import {fromRoot} from '../harness/paths';
import {getAppVersion} from '../../src/platform/getVersion';

interface Plan {
  error?: string;
  newCode?: number;
  newBuild?: number;
  gradle?: string;
  pbx?: string;
  appVersionSource?: string;
}
const {
  planBump,
}: {
  planBump: (input: {
    version: string;
    pkgVersion: string;
    gradle: string;
    pbx: string;
    appVersionSource: string;
  }) => Plan;
} = require('../../scripts/bump-version.js');

const gradle = 'versionCode 22\n        versionName "2.7.0"';
const appVersionSource = "const APP_VERSION = '2.7.0';\n";
const pbx =
  'CURRENT_PROJECT_VERSION = 22;\nMARKETING_VERSION = 2.7.0;\nCURRENT_PROJECT_VERSION = 22;\nMARKETING_VERSION = 2.7.0;';

it('bumps both platforms once', () => {
  const plan = planBump({version: '2.7.1', pkgVersion: '2.7.0', gradle, pbx, appVersionSource});
  expect(plan.error).toBeUndefined();
  expect(plan.gradle).toBe('versionCode 23\n        versionName "2.7.1"');
  expect(plan.pbx).toBe(
    'CURRENT_PROJECT_VERSION = 23;\nMARKETING_VERSION = 2.7.1;\nCURRENT_PROJECT_VERSION = 23;\nMARKETING_VERSION = 2.7.1;',
  );
  expect(plan.appVersionSource).toBe("const APP_VERSION = '2.7.1';\n");
});

it('the app reads the version package.json has (the bump writes both)', () => {
  expect(getAppVersion()).toBe(JSON.parse(fs.readFileSync(fromRoot('package.json'), 'utf8')).version);
});

it('refuses when getVersion.ts has no version constant to write', () => {
  expect(planBump({version: '2.8', pkgVersion: '2.7.0', gradle, pbx, appVersionSource: ''}).error).toMatch(
    /getVersion/,
  );
});

it('refuses a re-run with the same version, a lower one, and a non-version', () => {
  expect(planBump({version: '2.7.0', pkgVersion: '2.7.0', gradle, pbx, appVersionSource}).error).toMatch(/not higher/);
  expect(planBump({version: '2.6.9', pkgVersion: '2.7.0', gradle, pbx, appVersionSource}).error).toMatch(/not higher/);
  expect(planBump({version: 'v2.8', pkgVersion: '2.7.0', gradle, pbx, appVersionSource}).error).toMatch(
    /not a version/,
  );
  expect(planBump({version: '2.8', pkgVersion: '2.7.0', gradle, pbx, appVersionSource}).error).toBeUndefined();
});

it('refuses when a version field is missing or the iOS targets disagree', () => {
  expect(
    planBump({version: '2.8', pkgVersion: '2.7.0', gradle: 'versionCode 22', pbx, appVersionSource}).error,
  ).toMatch(/not found/);
  expect(
    planBump({
      version: '2.8',
      pkgVersion: '2.7.0',
      gradle,
      pbx: pbx.replace('CURRENT_PROJECT_VERSION = 22;', 'CURRENT_PROJECT_VERSION = 21;'),
      appVersionSource,
    }).error,
  ).toMatch(/disagree/);
});

/**
 * H5 (audit 2026-11-29; owner decision 5): the first 3.0 build is 40. A store
 * build of 3.0 numbered below it would sign every new iOS install as one from
 * before Pro (`originalAppVersion` < FIRST_3_0_BUILD), and so offer the
 * thank-you price to every new buyer.
 */
describe('the first 3.0 build', () => {
  const {FIRST_3_0_BUILD} = require('../../src/pro/eligibility') as {FIRST_3_0_BUILD: number};
  const {PRO_MAJOR} = require('../../src/pro/appVersion') as {PRO_MAJOR: number};
  const at = (code: number, build: number) => ({
    gradle: `versionCode ${code}\n        versionName "2.8.0"`,
    pbx: `CURRENT_PROJECT_VERSION = ${build};\nMARKETING_VERSION = 2.8.0;\nCURRENT_PROJECT_VERSION = ${build};\nMARKETING_VERSION = 2.8.0;`,
    appVersionSource: "const APP_VERSION = '2.8.0';\n",
  });

  it('3.0.0 from 2.8.0 at build 24 jumps both platforms to FIRST_3_0_BUILD', () => {
    const plan = planBump({version: '3.0.0', pkgVersion: '2.8.0', ...at(24, 24)});
    expect(plan.error).toBeUndefined();
    expect(plan.newCode).toBe(FIRST_3_0_BUILD);
    expect(plan.newBuild).toBe(FIRST_3_0_BUILD);
    expect(plan.gradle).toContain(`versionCode ${FIRST_3_0_BUILD}\n`);
    expect(plan.pbx).toBe(
      `CURRENT_PROJECT_VERSION = ${FIRST_3_0_BUILD};\nMARKETING_VERSION = 3.0.0;\nCURRENT_PROJECT_VERSION = ${FIRST_3_0_BUILD};\nMARKETING_VERSION = 3.0.0;`,
    );
  });

  it('any 3.x below the first 3.0 build jumps to it; at or past it, it is one more as always', () => {
    expect(planBump({version: '3.1', pkgVersion: '2.8.0', ...at(30, 30)}).newBuild).toBe(FIRST_3_0_BUILD);
    expect(planBump({version: '3.0.1', pkgVersion: '3.0.0', ...at(40, 40)}).newBuild).toBe(41);
    expect(planBump({version: '3.0.1', pkgVersion: '3.0.0', ...at(40, 40)}).newCode).toBe(41);
  });

  it('a 2.x stays one more: the jump is for Pro builds only', () => {
    const plan = planBump({version: '2.8.1', pkgVersion: '2.8.0', ...at(24, 24)});
    expect([plan.newCode, plan.newBuild]).toEqual([25, 25]);
  });

  it('keeps the platforms in step: both take the higher of the two, plus one', () => {
    const plan = planBump({version: '2.8.1', pkgVersion: '2.8.0', ...at(24, 26)});
    expect([plan.newCode, plan.newBuild]).toEqual([27, 27]);
    const pro = planBump({version: '3.0.0', pkgVersion: '2.8.0', ...at(45, 24)});
    expect([pro.newCode, pro.newBuild]).toEqual([46, 46]);
  });

  it('standing rule: once the app is 3.x, no shipped build number is below FIRST_3_0_BUILD', () => {
    const version = JSON.parse(fs.readFileSync(fromRoot('package.json'), 'utf8')).version as string;
    if (Number(version.split('.')[0]) < PRO_MAJOR) {
      return; // still 2.x: the bump above is what moves it
    }
    const code = Number(/versionCode\s+(\d+)/.exec(fs.readFileSync(fromRoot('android/app/build.gradle'), 'utf8'))?.[1]);
    const builds = [
      ...fs
        .readFileSync(fromRoot('ios/zero.xcodeproj/project.pbxproj'), 'utf8')
        .matchAll(/CURRENT_PROJECT_VERSION\s*=\s*(\d+);/g),
    ].map(match => Number(match[1]));
    expect(Math.min(code, ...builds)).toBeGreaterThanOrEqual(FIRST_3_0_BUILD);
  });
});
