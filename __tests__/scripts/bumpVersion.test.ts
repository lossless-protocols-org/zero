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
 * Build numbers (pricing change 2026-12-13): with no thank-you price there is no longer a
 * "first 3.0 build" that a store-signed original build is compared with, so a 3.x version is
 * numbered like any other: the higher of the two platforms, plus one. 3.0 is already at 40.
 */
describe('the next build number', () => {
  const at = (code: number, build: number) => ({
    gradle: `versionCode ${code}\n        versionName "2.8.0"`,
    pbx: `CURRENT_PROJECT_VERSION = ${build};\nMARKETING_VERSION = 2.8.0;\nCURRENT_PROJECT_VERSION = ${build};\nMARKETING_VERSION = 2.8.0;`,
    appVersionSource: "const APP_VERSION = '2.8.0';\n",
  });

  it('is one more for a 3.x as for a 2.x: no jump to a first Pro build', () => {
    expect(planBump({version: '3.0.0', pkgVersion: '2.8.0', ...at(24, 24)}).newBuild).toBe(25);
    expect(planBump({version: '3.0.1', pkgVersion: '3.0.0', ...at(40, 40)}).newBuild).toBe(41);
    const plan = planBump({version: '2.8.1', pkgVersion: '2.8.0', ...at(24, 24)});
    expect([plan.newCode, plan.newBuild]).toEqual([25, 25]);
  });

  it('keeps the platforms in step: both take the higher of the two, plus one', () => {
    const plan = planBump({version: '2.8.1', pkgVersion: '2.8.0', ...at(24, 26)});
    expect([plan.newCode, plan.newBuild]).toEqual([27, 27]);
    const pro = planBump({version: '3.0.0', pkgVersion: '2.8.0', ...at(45, 24)});
    expect([pro.newCode, pro.newBuild]).toEqual([46, 46]);
  });

  it('no longer reads src/pro/eligibility.ts, which is gone', () => {
    expect(fs.readFileSync(fromRoot('scripts', 'bump-version.js'), 'utf8')).not.toMatch(/eligibility|FIRST_3_0_BUILD/);
  });
});
