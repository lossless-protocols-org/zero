/**
 * Launch item C-04: a release is built with the tools the repository names
 * (bun, node, Java and the NDK for Android, Xcode for iOS), and the versions
 * are written down. scripts/release.sh runs the gate; `bun run check` does
 * not. Each case builds a tiny tree with stub tools ahead of the real ones.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const SCRIPT = fromRoot('scripts', 'check-toolchain.mjs');
const NODE = process.version.replace(/^v/, '');

interface Tools {
  bun?: string;
  node?: string;
  java?: string;
  xcode?: string;
  /** The NDK folder that exists in the stub SDK. */
  ndkInstalled?: string;
  /** Another SDK folder to use instead of the stub one. */
  sdk?: string;
}
const run = (
  args: string[],
  {bun = '1.4.4', node = NODE, java = '17.0.20.1', xcode = '27.2', ndkInstalled = '28.0.1', sdk}: Tools = {},
) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'toolchain-'));
  const put = (relative: string, text: string, mode?: number): void => {
    fs.mkdirSync(path.dirname(path.join(root, relative)), {recursive: true});
    fs.writeFileSync(path.join(root, relative), text, mode === undefined ? undefined : {mode});
  };
  put('package.json', JSON.stringify({packageManager: 'bun@1.4.4'}));
  put('.nvmrc', `${node}\n`);
  put('scripts/toolchain-pins.json', JSON.stringify({xcode: '27.2', java: 17}));
  put('android/build.gradle', 'ext {\n        ndkVersion = "28.0.1"\n}\n');
  put(`sdk/ndk/${ndkInstalled}/source.properties`, `Pkg.Desc = Android NDK\nPkg.Revision = ${ndkInstalled}\n`);
  put('bin/bun', `#!/bin/sh\necho ${bun}\n`, 0o755);
  put('bin/java', `#!/bin/sh\necho 'openjdk version "${java}" 2026-08-18 LTS' >&2\n`, 0o755);
  put('bin/xcodebuild', `#!/bin/sh\necho 'Xcode ${xcode}'\necho 'Build version 27B52'\n`, 0o755);
  const result = spawnSync(process.execPath, [SCRIPT, ...args.map(arg => arg.replace('$ROOT', root))], {
    env: {
      ...process.env,
      ZERO_TOOLCHAIN_ROOT: root,
      ANDROID_HOME: sdk ?? path.join(root, 'sdk'),
      PATH: `${path.join(root, 'bin')}:${process.env['PATH'] ?? ''}`,
    },
    encoding: 'utf8',
  });
  const written = fs.existsSync(path.join(root, 'out/versions.txt'))
    ? fs.readFileSync(path.join(root, 'out/versions.txt'), 'utf8')
    : null;
  fs.rmSync(root, {recursive: true, force: true});
  return {code: result.status, said: `${result.stdout}${result.stderr}`, written};
};

it('passes the named tools and writes the versions down (Android: bun, node, java, NDK)', () => {
  const result = run(['android', '--write', '$ROOT/out/versions.txt']);
  expect(result.said).not.toMatch(/FAILED/);
  expect(result.code).toBe(0);
  expect(result.written).toBe(`bun 1.4.4\nnode ${NODE}\njava 17.0.20.1\nndk 28.0.1\n`);
});

it('passes the named tools for iOS (bun, node, Xcode) without asking for Java or the NDK', () => {
  const result = run(['ios', '--write', '$ROOT/out/versions.txt'], {java: '25.0.1', ndkInstalled: '30.0.0'});
  expect(result.code).toBe(0);
  expect(result.written).toBe(`bun 1.4.4\nnode ${NODE}\nxcode Xcode 27.2 Build version 27B52\n`);
});

it.each([
  ['another bun', 'android', {bun: '1.4.5'}, /bun is 1\.4\.5, the repository names 1\.4\.4/],
  ['another node', 'android', {node: '22.13.0-not-this-one'}, /node is .*the repository names 22\.13\.0-not-this-one/],
  ['another Java major', 'android', {java: '25.0.1'}, /java is 25\.0\.1/],
  ['an NDK that is not the one named', 'android', {ndkInstalled: '28.0.2'}, /ndk is not found/],
  ['another Xcode', 'ios', {xcode: '26.6'}, /xcode is Xcode 26\.6/],
  ['an Xcode whose number only starts the same', 'ios', {xcode: '27.21'}, /xcode is Xcode 27\.21/],
] as const)('refuses %s and writes nothing', (_name, platform, tools, message) => {
  const result = run([platform, '--write', '$ROOT/out/versions.txt'], tools);
  expect(result.said).toMatch(message);
  expect(result.code).toBe(1);
  expect(result.written).toBeNull();
});

it('passes a pre-release NDK under the named folder, but says so and writes its full revision down', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'toolchain-ndk-'));
  fs.mkdirSync(path.join(root, 'ndk/28.0.1'), {recursive: true});
  fs.writeFileSync(path.join(root, 'ndk/28.0.1/source.properties'), 'Pkg.Revision = 28.0.1-beta3\n');
  const result = run(['android', '--write', '$ROOT/out/versions.txt'], {ndkInstalled: '0.0.0', sdk: root});
  fs.rmSync(root, {recursive: true, force: true});
  expect(result.said).toMatch(/WARNING the NDK 28\.0\.1 is a pre-release \(28\.0\.1-beta3\)/);
  expect(result.code).toBe(0);
  expect(result.written).toContain('ndk 28.0.1-beta3\n');
});

it('refuses an unknown platform or switch', () => {
  expect(run(['windows']).code).toBe(1);
  expect(run(['android', '--skip']).code).toBe(1);
});
