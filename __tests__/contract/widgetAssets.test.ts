/**
 * The widgets' colours stay zero's colours (audit 2026-11-08 §6.3): every
 * role in contracts/widget-assets.json that names an app token (`app`) has
 * exactly the value ThemeContext gives that token, light and dark. Roles
 * without one are the widget's own (contrast at widget sizes, Material roles)
 * and are pinned by the generator's --check instead.
 */
import fs from 'node:fs';
import {fromRoot} from '../harness/paths';
import widgetAssets from '../../contracts/widget-assets.json';

type Mode = 'light' | 'dark';

/** The app's palette as ThemeContext declares it (the object literal, read as text). */
const appPalette = (mode: Mode): Record<string, string> => {
  const source = fs.readFileSync(fromRoot('src', 'ui', 'context', 'ThemeContext.tsx'), 'utf8');
  const name = mode === 'light' ? 'LightColors' : 'DarkColors';
  const body = new RegExp(`const ${name}: ThemeColors = \\{([\\s\\S]*?)\\n\\};`).exec(source)?.[1];
  if (!body) {
    throw new Error(`${name} not found in ThemeContext.tsx`);
  }
  return Object.fromEntries([...body.matchAll(/(\w+): '(#[0-9a-fA-F]{6})'/g)].map(([, key, value]) => [key, value]));
};

interface Role {
  light: string;
  dark: string;
  app?: Partial<Record<Mode, string>>;
}

const roles = Object.entries(widgetAssets.palette as Record<string, Role>);

it('reads the app palette (both modes, every token)', () => {
  expect(Object.keys(appPalette('light')).length).toBeGreaterThan(10);
  expect(Object.keys(appPalette('dark')).sort()).toEqual(Object.keys(appPalette('light')).sort());
});

it.each(
  roles.flatMap(([role, spec]) => (['light', 'dark'] as const).filter(m => spec.app?.[m]).map(m => [role, m] as const)),
)('%s (%s) equals its app token', (role, mode) => {
  const spec = widgetAssets.palette[role as keyof typeof widgetAssets.palette] as Role;
  const token = spec.app?.[mode] ?? '';
  expect(spec[mode].toUpperCase()).toBe(appPalette(mode)[token]?.toUpperCase());
});

/**
 * D-04 (owner, 2026-12-13): the Android 15-and-lower picker preview is a fixed picture, so its
 * made-up figure follows the phone's locale through resource variants: "12.345" in German,
 * "12 345" in French, "12'345" in Swiss German, and the en-US "12,345" where nothing else applies.
 */
describe('the static widget preview figure follows the locale', () => {
  const month = (dir: string): string | undefined => {
    const file = fromRoot('android', 'app', 'src', 'main', 'res', dir, 'widget_preview_strings.xml');
    if (!fs.existsSync(file)) return undefined;
    return /name="widget_preview_month"[^>]*>([^<]*)</.exec(fs.readFileSync(file, 'utf8'))?.[1]?.replace(/\\'/g, "'"); // Android escapes an apostrophe as \'
  };
  it.each([
    ['values', '12,345'],
    ['values-de', '12.345'],
    ['values-fr', '12 345'],
    ['values-de-rCH', "12'345"],
    ['values-pt-rPT', '12 345'],
  ])('%s shows %s', (dir, figure) => {
    expect(month(dir)).toBe(figure);
  });
  // The budget line under the bar carries a figure too: "2.655 left" in German, not "2,655 left",
  // which a German reader takes for two and a bit (device pass W11 addendum 3).
  it.each([
    ['values-de', '2.655 left'],
    ['values-fr', '2 655 left'],
    ['values-de-rCH', "2'655 left"],
    // Android's legacy code for Indonesian is `in`; some versions match only values-in (review W12 L1).
    ['values-in', '2.655 left'],
    ['values-id', '2.655 left'],
  ])('%s budget line reads %s', (dir, line) => {
    const file = fromRoot('android', 'app', 'src', 'main', 'res', dir, 'widget_preview_strings.xml');
    const text = /name="widget_preview_left"[^>]*>([^<]*)</.exec(fs.readFileSync(file, 'utf8'))?.[1];
    expect(text?.replace(/\\'/g, "'")).toBe(line); // Android escapes an apostrophe as \'
  });
  it('writes no variant that only repeats the default', () => {
    expect(month('values-hi')).toBeUndefined();
  });
});

/**
 * E-08 (owner ruling): zero lays out left to right in every language. The app does so through
 * `android:supportsRtl="false"`, but a widget is drawn by the launcher, which follows the
 * phone's language: in Arabic the placed widget came out mirrored (device test W13). Every
 * widget layout therefore fixes its own direction on its root view.
 */
describe('every Android widget layout lays out left to right', () => {
  const layoutDir = fromRoot('android', 'app', 'src', 'main', 'res', 'layout');
  const layouts = fs.readdirSync(layoutDir).filter(name => name.startsWith('zero_widget_'));
  it('finds the widget layouts', () => {
    expect(layouts.length).toBeGreaterThan(5);
  });
  it.each(layouts)('%s sets layoutDirection="ltr" on its root', name => {
    const xml = fs.readFileSync(`${layoutDir}/${name}`, 'utf8');
    const root = /<(?!\?|!--)[A-Za-z][\w.]*\b[^>]*>/.exec(xml)?.[0] ?? '';
    expect(root).toContain('android:layoutDirection="ltr"');
  });
});
