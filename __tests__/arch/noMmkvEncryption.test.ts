/**
 * zero ships no encryption code of its own (launch item C-19). Backups use
 * the operating system's ciphers (CryptoKit / CommonCrypto on iOS, the
 * platform `Cipher` on Android), which is why `ITSAppUsesNonExemptEncryption`
 * is `false` in ios/zero/Info.plist.
 *
 * MMKV carries an OpenSSL-derived AES of its own. On iOS it is compiled out
 * with `MMKV_DISABLE_CRYPT`, set by the Podfile for both MMKVCore and
 * NitroMmkv (the define changes `MMKVConfig`'s layout, so the two must agree),
 * and react-native-mmkv's `HybridMMKV.cpp` is patched to build without the
 * crypt API. Passing an `encryptionKey` or calling `recrypt` would throw at
 * run time on iOS, and on Android (whose prebuilt libmmkv.so still links its
 * AES) would really run MMKV's own cipher. So neither may appear in src/ or
 * App.tsx.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

/**
 * MMKV's encryption surface: the config keys and `recrypt`. Its bare
 * `encrypt()` / `decrypt()` share a name with NativeBackup's OS-cipher calls,
 * so they are not matched here; the patched native build throws on them.
 */
const MMKV_CRYPTO = /\b(encryptionKey|encryptionType|recrypt)\b/;

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const findingsIn = (file: string, text: string): string[] =>
  text
    .split('\n')
    .map((line, index) => ({line, at: index + 1}))
    .filter(({line}) => MMKV_CRYPTO.test(line))
    .map(({line, at}) => `${path.relative(fromRoot(), file)}:${at} ${line.trim()}`);

describe('no MMKV encryption (C-19)', () => {
  it('flags each form of MMKV encryption', () => {
    const samples = [
      "createMMKV({id: 'x', encryptionKey: 'k'})",
      "createMMKV({id: 'x', encryptionType: 'AES-256'})",
      "storage.recrypt('k')",
      'storage.recrypt(undefined)',
    ];
    for (const sample of samples) {
      expect(findingsIn('sample.ts', sample)).toHaveLength(1);
    }
    expect(findingsIn('sample.ts', "createMMKV({id: 'zero-app-storage'})")).toEqual([]);
  });

  it('src/ and App.tsx never pass an encryption key to MMKV or re-key it', () => {
    const sources = [...walk(fromRoot('src')), fromRoot('App.tsx')].filter(file => /\.(ts|tsx|js|jsx)$/.test(file));
    const findings = sources.flatMap(file => findingsIn(file, fs.readFileSync(file, 'utf8')));
    expect(findings).toEqual([]);
  });

  it('the Podfile compiles MMKV without its AES for both pods', () => {
    const podfile = fs.readFileSync(fromRoot('ios', 'Podfile'), 'utf8');
    expect(podfile).toMatch(/MMKV_DISABLE_CRYPT/);
    expect(podfile).toMatch(/['"]MMKVCore['"]/);
    expect(podfile).toMatch(/['"]NitroMmkv['"]/);
  });

  it('react-native-mmkv is patched to build without the crypt API', () => {
    const pkg = JSON.parse(fs.readFileSync(fromRoot('package.json'), 'utf8')) as {
      patchedDependencies?: Record<string, string>;
    };
    const entry = Object.entries(pkg.patchedDependencies ?? {}).find(([name]) => name.startsWith('react-native-mmkv@'));
    expect(entry).toBeDefined();
    const patch = fs.readFileSync(fromRoot(entry?.[1] ?? 'missing'), 'utf8');
    expect(patch).toMatch(/MMKV_DISABLE_CRYPT/);
  });
});
