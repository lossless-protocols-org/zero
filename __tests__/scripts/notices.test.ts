/**
 * Launch item C-24: the app bundles the licence notices of every runtime
 * dependency, the bundled font and zero's own GPL-3.0 notice with its source
 * link (src/constants/notices.json, made by scripts/notices.mjs and shown under
 * Settings > Licences). These cases fail when a runtime dependency has no
 * entry, when the file is stale, and when a dependency ships no licence text.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const SCRIPT = fromRoot('scripts', 'notices.mjs');

type Notices = {source: string; entries: Array<{name: string; version: string | null; licence: string; text: string}>};

const readNotices = (file: string): Notices =>
  // The file is the script's own JSON.stringify output of exactly this shape.
  JSON.parse(fs.readFileSync(file, 'utf8')) as Notices;

const run = (args: string[], root?: string) => {
  const result = spawnSync('node', [SCRIPT, ...args], {
    env: root === undefined ? process.env : {...process.env, ZERO_NOTICES_ROOT: root},
    encoding: 'utf8',
  });
  return {code: result.status, said: `${result.stdout}${result.stderr}`};
};

describe('the notices file in this tree', () => {
  it('is current: regenerating it changes nothing', () => {
    const result = run(['--check']);
    expect(result.said).toContain('is current');
    expect(result.code).toBe(0);
  });

  it('has an entry with a licence text for every runtime dependency in package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(fromRoot('package.json'), 'utf8')) as {dependencies: Record<string, string>}; // package.json is JSON with a dependencies map.
    const notices = readNotices(fromRoot('src', 'constants', 'notices.json'));
    const named = new Map(notices.entries.map(entry => [entry.name, entry]));
    const missing = Object.keys(pkg.dependencies).filter(name => !(named.get(name)?.text ?? '').trim());
    expect(missing).toEqual([]);
  });

  it("carries zero's own notice with its source link, the full GPL-3.0 text and the font's licence", () => {
    const notices = readNotices(fromRoot('src', 'constants', 'notices.json'));
    expect(notices.source).toBe('https://github.com/lossless-protocols-org/zero');
    const [first] = notices.entries;
    expect(first?.name).toBe('zero');
    expect(first?.text).toContain('GNU General Public License');
    expect(first?.text).toContain(notices.source);
    const text = (name: string) => notices.entries.find(entry => entry.name === name)?.text ?? '';
    expect(text('GNU General Public License, version 3')).toContain('TERMS AND CONDITIONS');
    expect(text('Google Sans Code (font)')).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });
});

describe('the script on a small tree', () => {
  const makeTree = (deps: Record<string, string | null>) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notices-'));
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
      fs.writeFileSync(path.join(root, file), text);
    };
    write(
      'package.json',
      JSON.stringify({
        version: '3.0.0',
        license: 'GPL-3.0-or-later',
        repository: {url: 'https://github.com/example/zero'},
        dependencies: Object.fromEntries(Object.keys(deps).map(name => [name, '1.0.0'])),
      }),
    );
    write('NOTICE', 'zero notice');
    write('LICENSE', 'GPL TERMS AND CONDITIONS');
    write('LICENSES/third-party/GoogleSansCode-OFL.txt', 'SIL OPEN FONT LICENSE Version 1.1');
    // The native half (nativeNotices.test.ts) needs its inputs; here a build with no native library.
    write(
      'LICENSES/native-manifest.json',
      JSON.stringify({android: {}, androidNative: {}, androidNotShipped: {}, ios: {}}),
    );
    write('LICENSES/native/android-play-runtime.txt', '');
    write('LICENSES/native/android-foss-runtime.txt', '');
    write('ios/Podfile.lock', 'PODS:\n\nDEPENDENCIES:\n');
    write('node_modules/react-native/gradle/libs.versions.toml', '[versions]\n');
    for (const [name, licence] of Object.entries(deps)) {
      write(`node_modules/${name}/package.json`, JSON.stringify({version: '1.0.0', license: 'MIT'}));
      if (licence !== null) {
        write(`node_modules/${name}/LICENSE`, licence);
      }
    }
    fs.mkdirSync(path.join(root, 'src', 'constants'), {recursive: true});
    return root;
  };

  it('writes one entry per dependency, then passes --check, then fails --check once a dependency is added', () => {
    const root = makeTree({left: 'MIT left', '@scope/right': 'MIT right'});
    try {
      expect(run([], root).code).toBe(0);
      const names = readNotices(path.join(root, 'src/constants/notices.json')).entries.map(entry => entry.name);
      expect(names).toEqual([
        'zero',
        '@scope/right',
        'left',
        'Google Sans Code (font)',
        'GNU General Public License, version 3',
      ]);
      expect(run(['--check'], root).code).toBe(0);

      const pkgFile = path.join(root, 'package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')) as {dependencies: Record<string, string>}; // written above
      pkg.dependencies['added'] = '1.0.0';
      fs.writeFileSync(pkgFile, JSON.stringify(pkg));
      fs.mkdirSync(path.join(root, 'node_modules/added'), {recursive: true});
      fs.writeFileSync(path.join(root, 'node_modules/added/package.json'), JSON.stringify({version: '1.0.0'}));
      fs.writeFileSync(path.join(root, 'node_modules/added/LICENSE'), 'MIT added');
      const stale = run(['--check'], root);
      expect(stale.code).toBe(1);
      expect(stale.said).toContain('stale');
    } finally {
      fs.rmSync(root, {recursive: true, force: true});
    }
  });

  it('refuses a dependency with no licence file and no kept copy, and names it', () => {
    const root = makeTree({bare: null});
    try {
      const result = run([], root);
      expect(result.code).toBe(1);
      expect(result.said).toContain('bare ships no licence file');
      fs.mkdirSync(path.join(root, 'LICENSES/third-party'), {recursive: true});
      fs.writeFileSync(path.join(root, 'LICENSES/third-party/bare.txt'), 'MIT bare, from its repository');
      expect(run([], root).code).toBe(0);
    } finally {
      fs.rmSync(root, {recursive: true, force: true});
    }
  });
});
