/**
 * Launch items B-11, B-17: the purchase-sample capture build. `gradle -PzeroCapturePurchaseSample`
 * makes a Play build that logs each purchase's signed JSON and signature and can open Play's sheet
 * without a licence key, so a licence tester's pending purchase can be copied into
 * play-licence-sample.json. Such a build must never be a release: the switch is read from gradle's
 * own command line only (not gradle.properties, not ORG_GRADLE_PROJECT_ variables), no script or
 * workflow passes it, and scripts/release.sh refuses an environment that names it.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fromRoot} from '../harness/paths';

const FLAG = 'zeroCapturePurchaseSample';

const made: string[] = [];
afterAll(() => {
  for (const dir of made) {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

/** release.sh copied alone into an empty folder: its refusals of the environment come before anything else. */
const releaseWith = (env: Record<string, string>): {status: number | null; out: string} => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'release-capture-')));
  made.push(root);
  fs.mkdirSync(path.join(root, 'scripts'));
  fs.copyFileSync(fromRoot('scripts', 'release.sh'), path.join(root, 'scripts', 'release.sh'));
  const result = spawnSync('bash', [path.join(root, 'scripts', 'release.sh'), 'android'], {
    env: {...process.env, ...env},
    encoding: 'utf8',
  });
  return {status: result.status, out: `${result.stdout}${result.stderr}`};
};

describe('the purchase-sample capture build', () => {
  it('is switched on only by -P on gradle’s command line, and only in the play flavour', () => {
    const gradle = fs.readFileSync(fromRoot('android', 'app', 'build.gradle'), 'utf8');
    expect(gradle).toContain(`gradle.startParameter.projectProperties.containsKey("${FLAG}")`);
    // hasProperty/findProperty also read gradle.properties and ORG_GRADLE_PROJECT_ variables.
    expect(gradle).not.toMatch(new RegExp(`(hasProperty|findProperty|property)\\(\\s*["']${FLAG}`));
    const play = /\n\s*play \{([^}]*)\}/.exec(gradle)?.[1] ?? '';
    expect(play).toContain('buildConfigField "boolean", "LOG_PURCHASE_SAMPLE"');
    const foss = /\n\s*foss \{([^}]*)\}/.exec(gradle)?.[1] ?? '';
    expect(foss).not.toContain('LOG_PURCHASE_SAMPLE');
  });

  it('is never asked for by a script, a workflow or a package script', () => {
    const files = [
      ...(fs.readdirSync(fromRoot('scripts'), {recursive: true}) as string[]) // Cast: no encoding option, so names are strings.
        .filter(name => /\.(mjs|js|sh)$/.test(name))
        .map(name => fromRoot('scripts', name)),
      ...fs.readdirSync(fromRoot('.github', 'workflows')).map(name => fromRoot('.github', 'workflows', name)),
      fromRoot('package.json'),
    ];
    const asking = files.flatMap(file =>
      fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .filter(line => line.includes(FLAG) && /gradlew|gradle /.test(line))
        .map(line => `${path.relative(fromRoot(), file)}: ${line.trim()}`),
    );
    expect(asking).toEqual([]);
  });

  it.each([
    [`ORG_GRADLE_PROJECT_${FLAG}`, 'true'],
    ['GRADLE_OPTS', `-Dorg.gradle.project.${FLAG}=true`],
    ['JAVA_OPTS', `-P${FLAG}`],
  ])('scripts/release.sh refuses when %s names it, before anything else runs', (name, value) => {
    const result = releaseWith({[name]: value});
    expect(result.out).toMatch(new RegExp(`Refusing: .*${FLAG}`));
    expect(result.status).toBe(1);
  });

  it('scripts/release.sh without it goes on to its next refusal (this folder is not a git checkout)', () => {
    const result = releaseWith({});
    expect(result.out).not.toContain(FLAG);
    expect(result.out).toMatch(/Refusing: .*not the top of a git checkout/);
  });

  // CAPTURE.md §7: the hidden one-time product zero_key_check is bought only from an activity that
  // adb starts. It must be switched off (and so impossible to start) in every other build.
  it('declares the key check activity in the play manifest only, enabled by the switch alone', () => {
    const manifestOf = (...parts: string[]): string => {
      const file = fromRoot('android', 'app', 'src', ...parts, 'AndroidManifest.xml');
      return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    };
    const play = manifestOf('play');
    const start = play.lastIndexOf('<activity', play.indexOf('android:name=".billing.KeyCheckActivity"'));
    expect(start).toBeGreaterThanOrEqual(0);
    const activity = play.slice(start, play.indexOf('/>', start) + 2);
    expect(activity).toContain('android:enabled="${keyCheckEnabled}"');
    // Exported, or `adb shell am start` could not reach it on a release build; disabled, nothing can.
    expect(activity).toContain('android:exported="true"');
    expect(activity).not.toContain('<intent-filter');
    for (const other of ['main', 'foss', 'debug', 'qa']) {
      expect(manifestOf(other)).not.toContain('KeyCheckActivity');
    }
    const gradle = fs.readFileSync(fromRoot('android', 'app', 'build.gradle'), 'utf8');
    const playBlock = /\n\s*play \{([^}]*)\}/.exec(gradle)?.[1] ?? '';
    expect(playBlock).toContain('manifestPlaceholders = [keyCheckEnabled: capturePurchaseSample.toString()]');
    expect(gradle.match(/keyCheckEnabled/g)).toHaveLength(1);
  });
});
