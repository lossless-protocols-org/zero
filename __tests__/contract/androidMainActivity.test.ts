/**
 * How Android starts and keeps zero's activities (manual-2026-12).
 *
 * F31 (B11, owner ruling A9): Android had no VIEW filter for zero:// links,
 * so a link from outside zero (another app, `am start`) never reached it,
 * while iOS opened the same link. A link only opens a form; nothing is saved
 * without a tap (src/navigation/linking.ts).
 *
 * F06: a system font-size or display-size change recreated the activity, so
 * the JS app remounted on Welcome or Home and a half-typed form was lost.
 * The activities take those changes themselves, as they already do for the
 * theme and rotation; React Native re-reads the font scale and dimensions on
 * onConfigurationChanged.
 *
 * The manifest is pinned here; the behaviour is checked on a device.
 */
import fs from 'node:fs';
import {fromRoot} from '../harness/paths';
import {deepLinking} from '../../src/navigation/linking';

const manifest = fs.readFileSync(fromRoot('android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');

/** One <activity> element, from its opening tag to its end (`/>` or `</activity>`). */
const activityOf = (name: string): string => {
  const start = manifest.lastIndexOf('<activity', manifest.indexOf(`android:name="${name}"`));
  const rest = manifest.slice(start);
  const open = rest.slice(0, rest.indexOf('>') + 1);
  return open.endsWith('/>') ? open : rest.slice(0, rest.indexOf('</activity>'));
};

const filtersOf = (activity: string): string[] =>
  [...activity.matchAll(/<intent-filter[^>]*>([\s\S]*?)<\/intent-filter>/g)].map(([, body]) => body ?? '');

describe('zero:// links from outside the app', () => {
  it('opens every link scheme the app routes, on the main activity, from any app or browser', () => {
    const schemes = deepLinking.prefixes.map(prefix => prefix.replace('://', ''));
    expect(schemes).toEqual(['zero']);
    const view = filtersOf(activityOf('.MainActivity')).filter(f => f.includes('android.intent.action.VIEW'));
    for (const scheme of schemes) {
      const filter = view.find(f => f.includes(`android:scheme="${scheme}"`));
      expect(filter).toBeDefined();
      // DEFAULT: an implicit intent (am start, another app) resolves; BROWSABLE: a link in a browser does.
      expect(filter).toContain('android.intent.category.DEFAULT');
      expect(filter).toContain('android.intent.category.BROWSABLE');
    }
  });

  it('keeps the quick-add sheet closed to other apps', () => {
    expect(activityOf('.quickadd.QuickAddActivity')).toContain('android:exported="false"');
  });
});

describe('a system font-size or display-size change', () => {
  it.each(['.MainActivity', '.quickadd.QuickAddActivity'])(
    'leaves %s running, so the screen and what was typed stay',
    name => {
      const changes = /android:configChanges="([^"]*)"/.exec(activityOf(name))?.[1]?.split('|') ?? [];
      expect(changes).toEqual(expect.arrayContaining(['fontScale', 'density']));
    },
  );
});
