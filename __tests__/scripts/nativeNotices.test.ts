/**
 * Launch item C-24, native half: the Licences screen also lists the native
 * libraries the app ships (Android: the play and foss release runtime
 * classpaths plus the C++ inside react-android; iOS: every pod in
 * ios/Podfile.lock). scripts/notices.mjs reads them from the checked-in
 * LICENSES/native-manifest.json and refuses when the manifest misses, or has
 * a stale version of, an artifact in the Gradle listing, the Podfile.lock or
 * React Native's native dependency list, so `--check` runs in jest without
 * Gradle. These cases fail when the manifest falls behind the build.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const SCRIPT = fromRoot('scripts', 'notices.mjs');

type Entry = {name: string; version: string | null; licence: string; text: string};
type Notices = {source: string; entries: Entry[]};
type Manifest = Record<string, Record<string, Record<string, string | boolean>>>;

const readJson = <T>(file: string): T =>
  // Both files are the script's own JSON.stringify output of exactly these shapes.
  JSON.parse(fs.readFileSync(file, 'utf8')) as T;

const run = (args: string[], root?: string) => {
  const result = spawnSync('node', [SCRIPT, ...args], {
    env: root === undefined ? process.env : {...process.env, ZERO_NOTICES_ROOT: root},
    encoding: 'utf8',
  });
  return {code: result.status, said: `${result.stdout}${result.stderr}`};
};

describe('the native notices in this tree', () => {
  const notices = readJson<Notices>(fromRoot('src', 'constants', 'notices.json'));
  const text = (name: string) => notices.entries.find(entry => entry.name === name)?.text ?? '';

  it('lists the Android libraries by platform: one Apache-2.0 text with every Apache library under it', () => {
    const apache = text('Android: Apache License 2.0');
    expect(apache).toContain('androidx.core:core');
    expect(apache).toContain('org.jetbrains.kotlin:kotlin-stdlib');
    expect(apache).toContain('com.facebook.soloader:soloader');
    expect(apache).toContain('Folly');
    expect(apache).toContain('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION');
  });

  it("names Google Play Billing under Google's SDK licence with its terms link, marked Google Play build only", () => {
    const play = notices.entries.find(entry => entry.name.startsWith('Android, Google Play build only'));
    expect(play?.licence).toBe('Android Software Development Kit License');
    expect(play?.text).toContain('com.android.billingclient:billing 9.1.0');
    expect(play?.text).toContain('https://developer.android.com/studio/terms');
  });

  it('keeps each MIT and BSD copyright line on both platforms', () => {
    expect(text('Android: Hermes')).toContain('Copyright (c) Meta Platforms, Inc. and affiliates.');
    expect(text('Android: Fresco')).toContain('MIT License');
    expect(text('Android: MMKV')).toContain('THL A29 Limited, a Tencent company');
    expect(text('Android: LLVM libc++ (libc++_shared.so)')).toContain('LLVM Exceptions');
    expect(text('iOS: Hermes')).toContain('Copyright (c) Meta Platforms, Inc. and affiliates.');
    expect(text('iOS: MMKV')).toContain('THL A29 Limited, a Tencent company');
    expect(text('iOS: glog')).toContain('Copyright (c) 2008, Google Inc.');
    expect(text('iOS: SocketRocket')).toContain('Copyright (c) 2016-present, Facebook, Inc.');
    expect(text('iOS: Apache License 2.0')).toContain('RCT-Folly 2024.11.18.00');
  });

  it('prints the Apache-2.0 text once per platform; Folly keeps only the farmhash MIT notice its LICENSE adds', () => {
    const APACHE = 'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION';
    const carrying = notices.entries
      .filter(entry => /^(Android|iOS)\b/.test(entry.name) && entry.text.includes(APACHE))
      .map(entry => entry.name);
    // libc++ is Apache-2.0 WITH LLVM-exception: the exception travels with its own copy. MMKV's
    // LICENSE.TXT is kept whole: it carries the licences of the third-party code inside MMKV.
    expect(carrying).toEqual([
      'Android: LLVM libc++ (libc++_shared.so)',
      'Android: MMKV',
      'Android: Apache License 2.0',
      'iOS: MMKV',
      'iOS: Apache License 2.0',
    ]);
    expect(text('Android: Folly')).toContain('Copyright (c) 2014 Google, Inc.');
    expect(text('iOS: Folly')).toContain('Copyright (c) 2014 Google, Inc.');
    expect(text('iOS: Apache License 2.0')).toContain('fast_float 8.0.0');
  });

  it('prints the full text of every non-Apache part Google lists inside the Play libraries', () => {
    for (const part of [
      'Animal Sniffer',
      'Checker Framework Annotations',
      'JSR 305',
      'ICU4C',
      'PCRE',
      'RE2',
      'STL',
      'UTF',
    ]) {
      const found = notices.entries.find(
        entry =>
          entry.name.startsWith('Android, Google Play build only: ') &&
          entry.name.split(': ')[1]?.split(', ').includes(part),
      );
      expect(found?.text.length ?? 0).toBeGreaterThan(200);
    }
    expect(text('Android, Google Play build only: zlib')).toContain('Jean-loup Gailly');
    expect(text('Android: Apache License 2.0')).toContain('Dagger');
  });

  it('gives every notice a unique name, so the list keys never collide', () => {
    const names = notices.entries.map(entry => entry.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('the script on a small tree with native libraries', () => {
  const PLAY = [
    "playReleaseRuntimeClasspath - Runtime classpath of '/play/release'.",
    '+--- com.facebook.react:react-android -> 0.88.1',
    '|    +--- androidx.core:core:1.13.1 -> 1.16.0 (*)',
    '|    \\--- org.jetbrains.kotlin:kotlin-stdlib-jdk7:1.8.0 -> 2.2.0 (c)',
    '+--- com.facebook.react:hermes-android -> com.facebook.hermes:hermes-android:260318099.0.5',
    '+--- com.facebook.react:react-native:+ -> com.facebook.react:react-android:0.88.1 (*)',
    '+--- project :react-native-mmkv',
    '|    \\--- io.github.zhongwuzw:mmkv:2.4.1',
    '+--- com.example:optional:1.0 (n)',
    '\\--- com.android.billingclient:billing:9.1.0',
    '',
  ].join('\n');
  const FOSS = PLAY.replace('\\--- com.android.billingclient:billing:9.1.0', '');
  const PODFILE_LOCK = [
    'PODS:',
    '  - glog (0.3.5):',
    '    - ReactNativeDependencies',
    '  - React-Core (0.88.1):',
    '    - glog',
    '  - React-Core/Default (0.88.1)',
    '  - ReactNativeDependencies (0.88.1)',
    '',
    'DEPENDENCIES:',
    '  - glog (from `build/rndeps-facades/glog`)',
    '',
  ].join('\n');
  const TOML = ['[versions]', 'agp = "8.0.0"', '# Native Dependencies', 'glog="0.3.5"', '', '[libraries]', ''].join(
    '\n',
  );
  const MANIFEST: Manifest = {
    android: {
      'androidx.core:core': {version: '1.16.0', name: 'AndroidX', licence: 'Apache-2.0', basis: 'test'},
      'com.android.billingclient:billing': {
        version: '9.1.0',
        playOnly: true,
        name: 'Google Play Billing Library',
        licence: 'Android Software Development Kit License',
        terms: 'https://developer.android.com/studio/terms',
        basis: 'test',
      },
      'com.facebook.hermes:hermes-android': {
        version: '260318099.0.5',
        name: 'Hermes',
        licence: 'MIT',
        text: 'LICENSES/third-party/native/hermes.txt',
        basis: 'test',
      },
      'com.facebook.react:react-android': {version: '0.88.1', npm: 'react-native'},
      'io.github.zhongwuzw:mmkv': {
        version: '2.4.1',
        name: 'MMKV',
        licence: 'BSD-3-Clause',
        text: 'LICENSES/third-party/native/mmkv.txt',
        basis: 'test',
      },
    },
    androidNative: {
      glog: {
        version: '0.3.5',
        toml: 'glog',
        name: 'glog',
        licence: 'BSD-3-Clause',
        text: 'LICENSES/third-party/native/glog.txt',
        basis: 'test',
      },
    },
    androidNotShipped: {},
    ios: {
      glog: {
        version: '0.3.5',
        name: 'glog',
        licence: 'BSD-3-Clause',
        text: 'LICENSES/third-party/native/glog.txt',
        basis: 'test',
      },
      'React-Core': {version: '0.88.1', npm: 'react-native'},
      ReactNativeDependencies: {version: '0.88.1', npm: 'react-native'},
    },
  };

  const makeTree = (manifest: Manifest) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'native-notices-'));
    const write = (file: string, body: string) => {
      fs.mkdirSync(path.dirname(path.join(root, file)), {recursive: true});
      fs.writeFileSync(path.join(root, file), body);
    };
    write(
      'package.json',
      JSON.stringify({
        version: '3.0.0',
        license: 'GPL-3.0-or-later',
        repository: {url: 'https://github.com/example/zero'},
        dependencies: {'react-native': '0.88.1'},
      }),
    );
    write('node_modules/react-native/package.json', JSON.stringify({version: '0.88.1', license: 'MIT'}));
    write('node_modules/react-native/LICENSE', 'MIT react-native');
    write('node_modules/react-native/gradle/libs.versions.toml', TOML);
    write('NOTICE', 'zero notice');
    write('LICENSE', 'GPL TERMS AND CONDITIONS');
    write('LICENSES/third-party/GoogleSansCode-OFL.txt', 'SIL OPEN FONT LICENSE Version 1.1');
    write('LICENSES/third-party/native/Apache-2.0.txt', 'Apache License Version 2.0 TERMS AND CONDITIONS');
    write('LICENSES/third-party/native/hermes.txt', 'MIT License\nCopyright (c) Meta Platforms, Inc. and affiliates.');
    write('LICENSES/third-party/native/mmkv.txt', 'Copyright (C) 2018 THL A29 Limited, a Tencent company.');
    write('LICENSES/third-party/native/glog.txt', 'Copyright (c) 2008, Google Inc.');
    write('LICENSES/native/android-play-runtime.txt', PLAY);
    write('LICENSES/native/android-foss-runtime.txt', FOSS);
    write('LICENSES/native-manifest.json', JSON.stringify(manifest, null, 2));
    write('ios/Podfile.lock', PODFILE_LOCK);
    fs.mkdirSync(path.join(root, 'src', 'constants'), {recursive: true});
    return root;
  };

  const without = (section: string, id: string): Manifest => {
    const copy = structuredClone(MANIFEST);
    delete copy[section]?.[id];
    return copy;
  };

  const withTree = (manifest: Manifest, body: (root: string) => void) => {
    const root = makeTree(manifest);
    try {
      body(root);
    } finally {
      fs.rmSync(root, {recursive: true, force: true});
    }
  };

  it('resolves the Gradle listing as Gradle did, writes the platform groups, then passes --check', () => {
    withTree(MANIFEST, root => {
      const wrote = run([], root);
      expect(wrote.said).toContain('wrote');
      expect(wrote.code).toBe(0);
      const notices = readJson<Notices>(path.join(root, 'src/constants/notices.json'));
      const names = notices.entries.map(entry => entry.name);
      expect(names).toEqual([
        'zero',
        'react-native',
        'Google Sans Code (font)',
        'Android: Hermes',
        'Android: MMKV',
        'Android: glog',
        'Android: Apache License 2.0',
        'Android, Google Play build only: Android Software Development Kit License',
        'iOS: glog',
        'GNU General Public License, version 3',
      ]);
      const apache = notices.entries.find(entry => entry.name === 'Android: Apache License 2.0')?.text ?? '';
      expect(apache).toContain('androidx.core:core 1.16.0');
      expect(apache).toContain('Apache License Version 2.0 TERMS AND CONDITIONS');
      const play = notices.entries.find(entry => entry.name.startsWith('Android, Google Play'))?.text ?? '';
      expect(play).toContain('com.android.billingclient:billing 9.1.0');
      expect(play).toContain('https://developer.android.com/studio/terms');
      expect(notices.entries.find(entry => entry.name === 'Android: Hermes')?.text).toContain(
        'com.facebook.hermes:hermes-android 260318099.0.5',
      );
      expect(run(['--check'], root).code).toBe(0);
    });
  });

  it.each([
    ['android', 'androidx.core:core', 'androidx.core:core 1.16.0'],
    ['android', 'com.facebook.hermes:hermes-android', 'com.facebook.hermes:hermes-android 260318099.0.5'],
    ['android', 'io.github.zhongwuzw:mmkv', 'io.github.zhongwuzw:mmkv 2.4.1'],
    ['ios', 'glog', 'glog 0.3.5'],
    ['ios', 'React-Core', 'React-Core 0.88.1'],
    ['androidNative', 'glog', 'glog 0.3.5'],
  ])('refuses when the manifest misses %s %s from the build, and names it', (section, id, named) => {
    withTree(without(section, id), root => {
      const result = run([], root);
      expect(result.code).toBe(1);
      expect(result.said).toContain(named);
      expect(run(['--check'], root).code).toBe(1);
    });
  });

  it('refuses a manifest version that is not the one the build resolved', () => {
    const stale = structuredClone(MANIFEST);
    const core = stale['android']?.['androidx.core:core'];
    if (core) {
      core['version'] = '1.13.1';
    }
    withTree(stale, root => {
      const result = run([], root);
      expect(result.code).toBe(1);
      expect(result.said).toContain('androidx.core:core 1.16.0');
    });
  });

  it('refuses when a Google Play only library is not marked so, or a library names no licence text that exists', () => {
    const unmarked = structuredClone(MANIFEST);
    const billing = unmarked['android']?.['com.android.billingclient:billing'];
    if (billing) {
      delete billing['playOnly'];
    }
    withTree(unmarked, root => {
      const result = run([], root);
      expect(result.code).toBe(1);
      expect(result.said).toContain('com.android.billingclient:billing');
    });
    withTree(MANIFEST, root => {
      fs.rmSync(path.join(root, 'LICENSES/third-party/native/hermes.txt'));
      const result = run([], root);
      expect(result.code).toBe(1);
      expect(result.said).toContain('LICENSES/third-party/native/hermes.txt');
    });
  });

  it('refuses a non-Apache part Google lists inside a Play library when its text is missing, and prints it once it is kept', () => {
    const listed = structuredClone(MANIFEST);
    const billing = listed['android']?.['com.android.billingclient:billing'];
    if (billing) {
      billing['googleNotices'] = 'Android SDK Platforms, Dagger, JSR 305';
    }
    withTree(listed, root => {
      const file = path.join(root, 'LICENSES/third-party/native/google-play-notices.json');
      const names = {'Android SDK Platforms': 'terms', Dagger: 'Apache-2.0', 'JSR 305': 'text'};
      fs.writeFileSync(file, JSON.stringify({names, texts: {}}));
      const refused = run([], root);
      expect(refused.code).toBe(1);
      expect(refused.said).toContain('JSR 305 (inside a Google Play library)');
      fs.writeFileSync(
        file,
        JSON.stringify({names, texts: {'JSR 305': 'Copyright (c) 2007-2009, JSR305 expert group'}}),
      );
      expect(run([], root).code).toBe(0);
      const notices = readJson<Notices>(path.join(root, 'src/constants/notices.json'));
      const jsr = notices.entries.find(entry => entry.name === 'Android, Google Play build only: JSR 305');
      expect(jsr?.text).toContain('JSR305 expert group');
      const apache = notices.entries.find(entry => entry.name === 'Android: Apache License 2.0');
      expect(apache?.text).toContain('Inside the Google Play libraries (Google Play build only): Dagger');
    });
  });

  it('is stale once the Gradle listing moves a library to a new version', () => {
    withTree(MANIFEST, root => {
      expect(run([], root).code).toBe(0);
      const listing = path.join(root, 'LICENSES/native/android-play-runtime.txt');
      fs.writeFileSync(listing, PLAY.replace('-> 1.16.0 (*)', '-> 1.17.0 (*)'));
      const result = run(['--check'], root);
      expect(result.code).toBe(1);
      expect(result.said).toContain('androidx.core:core 1.17.0');
    });
  });
});
