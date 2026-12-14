#!/usr/bin/env node
/**
 * The notices file the app shows under Settings > Licences (launch item C-24).
 *
 * MIT, ISC, BSD and Apache-2.0 ask that the copyright and licence notice travel
 * with every copy, the OFL asks the same of the bundled font, and GPL-3.0 asks
 * that a user can find zero's own licence and its source. This script gathers
 * all of them into src/constants/notices.json, which the app bundles:
 *
 *   - zero itself: NOTICE, the source link (package.json `repository`) and the
 *     full text of LICENSE;
 *   - every runtime dependency in package.json `dependencies`: its LICENSE file
 *     from node_modules/<name>/, or, for a package that ships none, the text
 *     kept in LICENSES/third-party/<name with "/" as "__">.txt (copied from the
 *     package's own repository at the installed version's tag);
 *   - the bundled font (assets/fonts/GoogleSansCode-*): LICENSES/third-party/GoogleSansCode-OFL.txt;
 *   - the native libraries the app ships, grouped by platform, from the
 *     checked-in LICENSES/native-manifest.json: Android's play and foss release
 *     runtime classpaths (the Gradle listings kept in LICENSES/native/), the C++
 *     React Native builds into react-android (its gradle/libs.versions.toml
 *     "Native Dependencies"), and every pod in ios/Podfile.lock. A library
 *     whose licence asks for its own copyright line (MIT, BSD, ...) gets its own
 *     notice from LICENSES/third-party/native/; every Apache-2.0 library is
 *     listed under one Apache-2.0 text; Google's Play libraries are named with
 *     the terms they are published under. Pods and Gradle modules built from an
 *     npm dependency (`npm` in the manifest) are covered by that package's notice.
 *
 * It refuses (exit 1) when a dependency has no licence text anywhere, or when
 * the manifest misses, or has another version of, a library in the build, so a
 * new dependency cannot ship without its notice.
 *
 *   node scripts/notices.mjs           write src/constants/notices.json
 *   node scripts/notices.mjs --check   exit 1 if the file is missing or stale
 *   node scripts/notices.mjs --native <play listing> <foss listing> [<Gradle user home>]
 *        rewrite LICENSES/native-manifest.json and LICENSES/native/ from the
 *        build: the two listings are the output of
 *        `./gradlew :app:dependencies --configuration {play,foss}ReleaseRuntimeClasspath`
 *        (run in android/), read with ios/Podfile.lock and React Native's
 *        libs.versions.toml. Versions are updated in place; a library the
 *        manifest has never seen is refused by name, to be added by hand with
 *        its licence, the basis for it and its text or terms. Google's list of
 *        the open-source parts inside each Play AAR is read from the Gradle
 *        cache under the Gradle user home (default ~/.gradle). Then run the
 *        script without arguments.
 *
 * `__tests__/scripts/notices.test.ts` and `nativeNotices.test.ts` run --check on
 * this tree, so a dependency added or moved without regenerating the file fails
 * `bun run check`. Node only, no dependencies, no network. For its tests only:
 * ZERO_NOTICES_ROOT points it at another tree.
 */
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = process.env.ZERO_NOTICES_ROOT ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'src', 'constants', 'notices.json');
const VENDORED = path.join(root, 'LICENSES', 'third-party');
const LICENCE_FILE = /^(licen[cs]e|copying)(\.(md|txt))?$/i;

const MANIFEST = 'LICENSES/native-manifest.json';
const LISTINGS = {play: 'LICENSES/native/android-play-runtime.txt', foss: 'LICENSES/native/android-foss-runtime.txt'};
const PODFILE_LOCK = 'ios/Podfile.lock';
const RN_TOML = 'node_modules/react-native/gradle/libs.versions.toml';
const APACHE_TEXT = 'LICENSES/third-party/native/Apache-2.0.txt';
/**
 * The open-source parts Google lists inside its Play AARs (third_party_licenses),
 * written by --native: `names` says how each is covered (the one Apache-2.0
 * text, Google's own terms, or its own text), `texts` holds each other text once,
 * keyed by the names that share it.
 */
const GOOGLE_NOTICES = 'LICENSES/third-party/native/google-play-notices.json';

const fail = message => {
  console.error(`notices: ${message}`);
  process.exit(1);
};

/** One text form for every source: LF line ends, no trailing spaces, no blank lines at either end. */
const clean = text =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trimEnd())
    .join('\n')
    .trim();

const read = file => clean(fs.readFileSync(file, 'utf8'));

/** A repository file the native half needs; refuses, naming it, when it is not there. */
const need = file => {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) {
    fail(`${file} is missing; the native libraries cannot be checked without it.`);
  }
  return fs.readFileSync(full, 'utf8');
};

const licenceTextOf = name => {
  const dir = path.join(root, 'node_modules', name);
  if (!fs.existsSync(path.join(dir, 'package.json'))) {
    fail(`${name} is in package.json dependencies but not installed (node_modules/${name}). Run bun install.`);
  }
  const own = fs
    .readdirSync(dir)
    .filter(file => LICENCE_FILE.test(file))
    .sort();
  if (own.length > 0) {
    return own.map(file => read(path.join(dir, file))).join('\n\n');
  }
  const kept = path.join(VENDORED, `${name.replace('/', '__')}.txt`);
  if (fs.existsSync(kept)) {
    return read(kept);
  }
  return fail(
    `${name} ships no licence file and LICENSES/third-party/${name.replace('/', '__')}.txt does not exist. ` +
      "Copy the licence from the package's repository at the installed version, then run node scripts/notices.mjs.",
  );
};

/**
 * The modules a Gradle `dependencies` listing resolved, as Gradle resolved them:
 * `g:a:1 -> 2` is 2, `g:a -> 2` is 2, `g:a:+ -> g2:a2:3` is g2:a2 at 3. A
 * constraint `(c)` or an unresolved `(n)` line puts nothing on the classpath,
 * and `project :x` is an npm package's own module (covered by its npm notice).
 */
const parseGradle = text => {
  const found = new Map();
  for (const raw of text.split('\n')) {
    const match = raw.match(/^[|\\+ -]*[+\\]--- (.+)$/);
    const line = match?.[1]?.trim() ?? '';
    if (!line || line.startsWith('project ') || / \((c|n)\)$/.test(line)) {
      continue;
    }
    const [requested = '', resolved] = line.replace(/ \(\*\)$/, '').split(' -> ');
    const [group, name, version] = requested.split(':');
    const swapped = resolved?.split(':');
    if (swapped?.length === 3) {
      found.set(`${swapped[0]}:${swapped[1]}`, swapped[2]);
    } else {
      found.set(`${group}:${name}`, resolved ?? version);
    }
  }
  return found;
};

/** Every pod in Podfile.lock's PODS section (subspecs folded into their pod), with its version. */
const parsePods = text => {
  const pods = new Map();
  const section = text.split(/\n(?=\S)/).find(part => part.startsWith('PODS:')) ?? '';
  for (const line of section.split('\n')) {
    const match = line.match(/^ {2}- "?([^ "(/]+)(?:\/[^ "(]+)?"? \(([^)]+)\)/);
    if (match?.[1] && match[2]) {
      pods.set(match[1], match[2]);
    }
  }
  return pods;
};

/** Podfile.lock EXTERNAL SOURCES `:path:` per pod, to tell a pod built from an npm package. */
const podPaths = text => {
  const paths = new Map();
  const section = text.split(/\n(?=\S)/).find(part => part.startsWith('EXTERNAL SOURCES:')) ?? '';
  let pod = '';
  for (const line of section.split('\n')) {
    const name = line.match(/^ {2}"?([^ ":]+)"?:$/);
    const where = line.match(/^ {4}:path: "?([^"]+)"?$/);
    if (name?.[1]) {
      pod = name[1];
    } else if (where?.[1] && pod) {
      paths.set(pod, where[1]);
    }
  }
  return paths;
};

/** React Native's "# Native Dependencies" block in libs.versions.toml: the C++ libraries in react-android. */
const parseNativeToml = text => {
  const versions = new Map();
  const block = text.split('# Native Dependencies')[1]?.split(/\n\s*\n/)[0] ?? '';
  for (const line of block.split('\n')) {
    const match = line.match(/^\s*([\w-]+)\s*=\s*"([^"]+)"/);
    if (match?.[1] && match[2]) {
      versions.set(match[1], match[2].replace(/_/g, '.'));
    }
  }
  return versions;
};

const loadManifest = () => {
  const manifest = JSON.parse(need(MANIFEST));
  for (const section of ['android', 'androidNative', 'androidNotShipped', 'ios']) {
    manifest[section] ??= {};
  }
  return manifest;
};

/** Every way the manifest is out of step with the build, one line each, naming the library. */
const nativeProblems = (manifest, dependencies) => {
  const problems = [];
  const flavours = Object.fromEntries(
    Object.entries(LISTINGS).map(([flavour, file]) => [flavour, parseGradle(need(file))]),
  );
  for (const [flavour, found] of Object.entries(flavours)) {
    for (const [id, version] of found) {
      const entry = manifest.android[id];
      if (!entry) {
        problems.push(`${id} ${version} (${flavour} release runtime classpath) has no entry in ${MANIFEST}`);
      } else if (entry.version !== version) {
        problems.push(`${id} ${version} (${flavour} release runtime classpath) is ${entry.version} in ${MANIFEST}`);
      }
    }
  }
  for (const [id, entry] of Object.entries(manifest.android)) {
    const inPlay = flavours.play.has(id);
    const inFoss = flavours.foss.has(id);
    if (!inPlay && !inFoss) {
      problems.push(`${id} ${entry.version} is in ${MANIFEST} but no longer in the build`);
    } else if (Boolean(entry.playOnly) !== (inPlay && !inFoss)) {
      problems.push(
        `${id} ${entry.version}: playOnly must be ${inPlay && !inFoss} (in play: ${inPlay}, in foss: ${inFoss})`,
      );
    }
  }
  const pods = parsePods(need(PODFILE_LOCK));
  for (const [pod, version] of pods) {
    const entry = manifest.ios[pod];
    if (!entry) {
      problems.push(`${pod} ${version} (ios/Podfile.lock) has no entry in ${MANIFEST}`);
    } else if (entry.version !== version) {
      problems.push(`${pod} ${version} (ios/Podfile.lock) is ${entry.version} in ${MANIFEST}`);
    }
  }
  for (const [pod, entry] of Object.entries(manifest.ios)) {
    if (!pods.has(pod)) {
      problems.push(`${pod} ${entry.version} is in ${MANIFEST} but no longer in ios/Podfile.lock`);
    }
  }
  const toml = parseNativeToml(need(RN_TOML));
  const listed = new Set(Object.keys(manifest.androidNotShipped));
  for (const [id, entry] of Object.entries(manifest.androidNative)) {
    if (entry.toml !== undefined) {
      listed.add(entry.toml);
      if (toml.get(entry.toml) !== entry.version) {
        problems.push(
          `${id} ${toml.get(entry.toml) ?? '(gone)'} (React Native's ${RN_TOML}) is ${entry.version} in ${MANIFEST}`,
        );
      }
    }
  }
  for (const [key, version] of toml) {
    if (!listed.has(key)) {
      problems.push(`${key} ${version} (React Native's native dependency, ${RN_TOML}) has no entry in ${MANIFEST}`);
    }
  }
  for (const section of ['android', 'androidNative', 'ios']) {
    for (const [id, entry] of Object.entries(manifest[section])) {
      if (entry.npm !== undefined) {
        if (!dependencies.includes(entry.npm)) {
          problems.push(`${id}: npm package ${entry.npm} is not a runtime dependency, so no notice covers it`);
        }
      } else if (!entry.name || !entry.licence) {
        problems.push(`${id}: needs a name and a licence in ${MANIFEST}`);
      } else if (entry.text !== undefined) {
        if (!fs.existsSync(path.join(root, entry.text))) {
          problems.push(`${id}: its licence text ${entry.text} does not exist`);
        }
      } else if (entry.licence !== 'Apache-2.0' && entry.terms === undefined) {
        problems.push(`${id}: ${entry.licence} needs its own text (a "text" file) or the terms it is published under`);
      }
    }
  }
  const listedInside = Object.values(manifest.android).flatMap(entry => entry.googleNotices?.split(', ') ?? []);
  if (listedInside.length > 0) {
    const google = JSON.parse(need(GOOGLE_NOTICES));
    const withText = new Set(Object.keys(google.texts ?? {}).flatMap(key => key.split(', ')));
    for (const name of new Set(listedInside)) {
      const how = google.names?.[name];
      if (how === undefined || (how === 'text' && !withText.has(name))) {
        problems.push(`${name} (inside a Google Play library) has no notice in ${GOOGLE_NOTICES}`);
      }
    }
  }
  return problems;
};

/** The native notices, Android first, then iOS: one per licence text, then the Apache-2.0 list, then Google's terms. */
const nativeNotices = manifest => {
  const unique = values => [...new Set(values)];
  const notices = [];
  const platforms = [
    ['Android', ['android', 'androidNative']],
    ['iOS', ['ios']],
  ];
  for (const [label, sections] of platforms) {
    const items = sections
      .flatMap(section =>
        Object.entries(manifest[section])
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([id, entry]) => {
            const where = entry.inside ? `, inside ${entry.inside}` : '';
            const only = entry.playOnly ? ' (Google Play build only)' : '';
            return {...entry, line: `${id} ${entry.version}${where}${only}`};
          }),
      )
      .filter(entry => entry.npm === undefined);
    const byText = new Map();
    for (const item of items.filter(entry => entry.text !== undefined)) {
      byText.set(item.text, [...(byText.get(item.text) ?? []), item]);
    }
    const own = [...byText].map(([file, group]) => ({
      name: `${label}: ${unique(group.map(entry => entry.name)).join(', ')}`,
      version: null,
      licence: unique(group.map(entry => entry.textLicence ?? entry.licence)).join(', '),
      text: `${group.map(entry => entry.line).join('\n')}\n\n${read(path.join(root, file))}`,
    }));
    notices.push(...own.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)));
    const google =
      label === 'Android' && items.some(entry => entry.googleNotices)
        ? JSON.parse(need(GOOGLE_NOTICES))
        : {names: {}, texts: {}};
    const insideApache = Object.keys(google.names)
      .filter(name => google.names[name] === 'Apache-2.0')
      .sort();
    const apache = items.filter(entry => entry.licence === 'Apache-2.0');
    if (apache.length > 0) {
      const lines = apache.map(entry => entry.line);
      if (insideApache.length > 0) {
        lines.push(`Inside the Google Play libraries (Google Play build only): ${insideApache.join(', ')}`);
      }
      notices.push({
        name: `${label}: Apache License 2.0`,
        version: null,
        licence: 'Apache-2.0',
        text: `${lines.join('\n')}\n\n${read(path.join(root, APACHE_TEXT))}`,
      });
    }
    const termed = items.filter(entry => entry.terms !== undefined);
    for (const licence of unique(termed.map(entry => entry.licence))) {
      const group = termed.filter(entry => entry.licence === licence);
      const only = group.every(entry => entry.playOnly) ? ', Google Play build only' : '';
      const inside = group
        .filter(entry => entry.googleNotices)
        .map(entry => `${entry.line.replace(' (Google Play build only)', '')}: ${entry.googleNotices}`);
      const parts = [
        group.map(entry => entry.line).join('\n'),
        unique(group.map(entry => `${licence}: ${entry.terms}`)).join('\n'),
      ];
      if (inside.length > 0) {
        parts.push(`Open-source parts Google lists inside these libraries:\n${inside.join('\n')}`);
      }
      notices.push({name: `${label}${only}: ${licence}`, version: null, licence, text: parts.join('\n\n')});
    }
    for (const [names, text] of Object.entries(google.texts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      notices.push({
        name: `${label}, Google Play build only: ${names}`,
        version: null,
        licence: 'see text',
        text: `Inside the Google Play libraries: ${names}\n\n${clean(text)}`,
      });
    }
  }
  return notices;
};

const build = () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const source = String(pkg.repository?.url ?? '')
    .replace(/^git\+/, '')
    .replace(/\.git$/, '');
  if (!source.startsWith('https://')) {
    fail('package.json has no https repository url, so the app cannot say where its source is.');
  }
  const dependencies = Object.keys(pkg.dependencies ?? {}).sort();
  const libraries = dependencies.map(name => {
    const dep = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8'));
    return {
      name,
      version: String(dep.version),
      licence: String(dep.license ?? 'see text'),
      text: licenceTextOf(name),
    };
  });
  const manifest = loadManifest();
  const problems = nativeProblems(manifest, dependencies);
  if (problems.length > 0) {
    fail(
      `the native libraries in ${MANIFEST} are out of step with the build:\n  - ${problems.join('\n  - ')}\n` +
        'Run node scripts/notices.mjs --native <play listing> <foss listing>, add any new library by hand, then run it without arguments.',
    );
  }
  return {
    source,
    entries: [
      {
        name: 'zero',
        version: String(pkg.version),
        licence: String(pkg.license),
        text: `${read(path.join(root, 'NOTICE'))}\n\nSource code: ${source}`,
      },
      ...libraries,
      {
        name: 'Google Sans Code (font)',
        version: null,
        licence: 'OFL-1.1',
        text: read(path.join(VENDORED, 'GoogleSansCode-OFL.txt')),
      },
      ...nativeNotices(manifest),
      {
        name: 'GNU General Public License, version 3',
        version: null,
        licence: 'GPL-3.0',
        text: read(path.join(root, 'LICENSE')),
      },
    ],
  };
};

/** Google's own list of the open-source parts inside one of its Play AARs, from the Gradle cache. */
const googleNoticesOf = (id, version, home) => {
  const [group = '', name = ''] = id.split(':');
  const dir = path.join(home, 'caches', 'modules-2', 'files-2.1', group, name, version);
  const aar = fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .map(hash => path.join(dir, hash, `${name}-${version}.aar`))
        .find(file => fs.existsSync(file))
    : undefined;
  if (aar === undefined) {
    return undefined;
  }
  try {
    const list = JSON.parse(execFileSync('unzip', ['-p', aar, 'third_party_licenses.json'], {encoding: 'utf8'}));
    const body = execFileSync('unzip', ['-p', aar, 'third_party_licenses.txt'], {maxBuffer: 1e8});
    const texts = new Map(
      Object.entries(list).map(([part, at]) => [
        part,
        clean(body.subarray(at.start, at.start + at.length).toString('utf8')),
      ]),
    );
    return {names: [...texts.keys()].sort().join(', '), texts};
  } catch {
    return undefined;
  }
};

/** --native: the manifest and the kept listings, brought in step with the build. */
const regenerate = (playListing, fossListing, gradleHome = path.join(os.homedir(), '.gradle')) => {
  if (!playListing || !fossListing) {
    fail('--native needs two files: the play and the foss release runtime classpath listings.');
  }
  const listings = {play: fs.readFileSync(playListing, 'utf8'), foss: fs.readFileSync(fossListing, 'utf8')};
  const manifest = fs.existsSync(path.join(root, MANIFEST))
    ? loadManifest()
    : {android: {}, androidNative: {}, androidNotShipped: {}, ios: {}};
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const dependencies = Object.keys(pkg.dependencies ?? {});
  const unknown = [];
  const googleTexts = new Map();
  const sorted = map => Object.fromEntries([...map].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

  const play = parseGradle(listings.play);
  const foss = parseGradle(listings.foss);
  const android = new Map();
  for (const id of new Set([...play.keys(), ...foss.keys()])) {
    const version = play.get(id) ?? foss.get(id);
    if (play.has(id) && foss.has(id) && play.get(id) !== foss.get(id)) {
      fail(`${id} resolves to ${play.get(id)} in play and ${foss.get(id)} in foss; the manifest holds one version.`);
    }
    const known = manifest.android[id];
    if (!known) {
      unknown.push(`${id} ${version} (Android)`);
      continue;
    }
    const {playOnly: _was, ...rest} = known;
    const entry = {...rest, version, ...(play.has(id) && !foss.has(id) ? {playOnly: true} : {})};
    if (entry.terms !== undefined) {
      const inside = googleNoticesOf(id, version, gradleHome);
      entry.googleNotices = inside?.names ?? entry.googleNotices;
      for (const [part, text] of inside?.texts ?? []) {
        googleTexts.set(part, text);
      }
    }
    android.set(id, entry);
  }

  const lock = need(PODFILE_LOCK);
  const paths = podPaths(lock);
  const ios = new Map();
  for (const [pod, version] of parsePods(lock)) {
    const known = manifest.ios[pod];
    const where = paths.get(pod) ?? '';
    const npm = where.match(/^\.\.\/node_modules\/((?:@[^/]+\/)?[^/]+)\/?/)?.[1];
    if (known) {
      ios.set(pod, {...known, version});
    } else if (npm && dependencies.includes(npm)) {
      ios.set(pod, {version, npm});
    } else if (where.startsWith('build/rncore-facades/')) {
      ios.set(pod, {version, npm: 'react-native'});
    } else {
      unknown.push(`${pod} ${version} (iOS)`);
    }
  }

  const toml = parseNativeToml(need(RN_TOML));
  const native = new Map();
  for (const [id, entry] of Object.entries(manifest.androidNative)) {
    native.set(
      id,
      entry.toml !== undefined && toml.has(entry.toml) ? {...entry, version: toml.get(entry.toml)} : entry,
    );
  }
  const listed = new Set([
    ...Object.keys(manifest.androidNotShipped),
    ...[...native.values()].map(entry => entry.toml),
  ]);
  for (const [key, version] of toml) {
    if (!listed.has(key)) {
      unknown.push(`${key} ${version} (C++ inside react-android)`);
    }
  }

  if (unknown.length > 0) {
    fail(
      `${MANIFEST} has never seen these libraries; add each by hand (name, licence, basis, and text or terms), then run --native again:\n  - ${unknown.join('\n  - ')}`,
    );
  }
  fs.mkdirSync(path.join(root, path.dirname(LISTINGS.play)), {recursive: true});
  fs.writeFileSync(path.join(root, LISTINGS.play), listings.play);
  fs.writeFileSync(path.join(root, LISTINGS.foss), listings.foss);
  const next = {
    about: manifest.about,
    android: sorted(android),
    androidNative: sorted(native),
    androidNotShipped: manifest.androidNotShipped,
    ios: sorted(ios),
  };
  fs.writeFileSync(path.join(root, MANIFEST), `${JSON.stringify(next, null, 2)}\n`);
  if (googleTexts.size > 0) {
    // Google's own terms cover the SDK text; an Apache-2.0 part is listed under the one Apache text.
    const how = (part, text) =>
      part === 'Android SDK Platforms' ? 'terms' : text.includes('Apache License') ? 'Apache-2.0' : 'text';
    const names = {};
    const byText = new Map();
    for (const [part, text] of [...googleTexts].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      names[part] = how(part, text);
      if (names[part] === 'text') {
        byText.set(text, [...(byText.get(text) ?? []), part]);
      }
    }
    const texts = Object.fromEntries([...byText].map(([text, parts]) => [parts.join(', '), text]));
    fs.writeFileSync(path.join(root, GOOGLE_NOTICES), `${JSON.stringify({names, texts}, null, 2)}\n`);
  }
  console.log(
    `notices: wrote ${MANIFEST} (${android.size} Android modules, ${native.size} C++ libraries in react-android, ${ios.size} pods). Now run node scripts/notices.mjs.`,
  );
};

if (process.argv.includes('--native')) {
  const at = process.argv.indexOf('--native');
  regenerate(process.argv[at + 1], process.argv[at + 2], process.argv[at + 3]);
} else {
  const text = `${JSON.stringify(build(), null, 2)}\n`;
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text) {
      fail('src/constants/notices.json is missing or stale. Run node scripts/notices.mjs and commit the result.');
    }
    console.log('notices: src/constants/notices.json is current.');
  } else {
    fs.writeFileSync(OUT, text);
    console.log(`notices: wrote src/constants/notices.json (${JSON.parse(text).entries.length} entries).`);
  }
}
