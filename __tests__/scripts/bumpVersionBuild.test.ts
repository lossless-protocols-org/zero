/**
 * Launch item C-09: `bun run version:set --build` makes the next build of the
 * same version (each store upload needs a new build number): the version
 * string stays, the build number goes up by one on Android and in every iOS
 * target.
 */
import {spawnSync} from 'node:child_process';
import {fromRoot} from '../harness/paths';

interface Plan {
  error?: string;
  oldCode?: number;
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
    version?: string;
    build?: boolean;
    pkgVersion: string;
    gradle: string;
    pbx: string;
    appVersionSource: string;
  }) => Plan;
} = require('../../scripts/bump-version.js');

const gradle = 'versionCode 40\n        versionName "3.0.0"';
const appVersionSource = "const APP_VERSION = '3.0.0';\n";
const target = 'CURRENT_PROJECT_VERSION = 40;\nMARKETING_VERSION = 3.0.0;';
const pbx = [target, target, target, target].join('\n');

it('keeps the version and adds one to the build number on Android and in all four iOS entries', () => {
  const plan = planBump({build: true, pkgVersion: '3.0.0', gradle, pbx, appVersionSource});
  expect(plan.error).toBeUndefined();
  expect(plan.gradle).toBe('versionCode 41\n        versionName "3.0.0"');
  expect(plan.pbx?.match(/CURRENT_PROJECT_VERSION = 41;/g)).toHaveLength(4);
  expect(plan.pbx?.match(/MARKETING_VERSION = 3\.0\.0;/g)).toHaveLength(4);
  expect(plan.appVersionSource).toBe(appVersionSource);
});

it('takes the higher of the two platforms, plus one, when they have drifted', () => {
  const plan = planBump({build: true, pkgVersion: '3.0.0', gradle: gradle.replace('40', '42'), pbx, appVersionSource});
  expect(plan.newCode).toBe(43);
  expect(plan.newBuild).toBe(43);
});

it('refuses --build together with a version, and iOS targets that disagree', () => {
  expect(planBump({build: true, version: '3.0.1', pkgVersion: '3.0.0', gradle, pbx, appVersionSource}).error).toMatch(
    /not both/,
  );
  const drifted = pbx.replace('CURRENT_PROJECT_VERSION = 40;', 'CURRENT_PROJECT_VERSION = 39;');
  expect(planBump({build: true, pkgVersion: '3.0.0', gradle, pbx: drifted, appVersionSource}).error).toMatch(
    /disagree/,
  );
});

it('refuses when the files do not all say the version being rebuilt', () => {
  const plan = planBump({
    build: true,
    pkgVersion: '3.0.0',
    gradle: gradle.replace('3.0.0', '2.8.0'),
    pbx,
    appVersionSource,
  });
  expect(plan.error).toMatch(/do not agree/);
});

it('still refuses a plain run with no version', () => {
  expect(planBump({pkgVersion: '3.0.0', gradle, pbx, appVersionSource}).error).toMatch(/not a version/);
});

it('prints the plan for the real tree with --build --dry-run and writes nothing', () => {
  const result = spawnSync('node', [fromRoot('scripts', 'bump-version.js'), '--build', '--dry-run'], {
    encoding: 'utf8',
  });
  expect(result.status).toBe(0);
  const android = /versionCode (\d+) → (\d+)/.exec(result.stdout);
  const ios = /CURRENT_PROJECT_VERSION (\d+) → (\d+)/.exec(result.stdout);
  expect(Number(android?.[2])).toBe(Number(android?.[1]) + 1);
  expect(ios?.[2]).toBe(android?.[2]);
  expect(result.stdout).toContain('nothing written');
});
