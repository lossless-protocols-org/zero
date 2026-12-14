/**
 * App Shortcuts run in the app, never in the widget extension (launch item D-03).
 *
 * ios/ZeroShared is compiled into the app and into the widget. When an App
 * Shortcut's intent is in both bundles' App Intents metadata and the app is
 * not running, linkd picks the extension ("Failed to find process state for
 * application bundle; will use extension if available") and asks it for the
 * AppShortcutsProvider, which only the app has: "Unable to run App Shortcut".
 * So every intent ZeroShortcuts offers is compiled out of the widget with
 * `#if !ZERO_WIDGET`, a condition only the widget target defines.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fromRoot} from '../harness/paths';

const read = (...parts: string[]): string => fs.readFileSync(fromRoot(...parts), 'utf8');
const sharedDir = fromRoot('ios', 'ZeroShared');
const sharedFiles = fs.readdirSync(sharedDir).filter(file => file.endsWith('.swift') && file !== 'Package.swift');

const shortcutIntents = [...read('ios', 'zero', 'Intents', 'ZeroShortcuts.swift').matchAll(/intent:\s*(\w+)\(/g)].map(
  ([, name]) => name ?? '',
);

/** The `#if` conditions in force on each line of `source` (`#else` negates the innermost one). */
const conditionsByLine = (source: string): string[][] => {
  const stack: string[] = [];
  return source.split('\n').map(line => {
    const directive = /^\s*#(if|elseif|else|endif)\b\s*(.*)$/.exec(line);
    if (directive) {
      const [, kind, condition = ''] = directive;
      if (kind === 'if') stack.push(condition.trim());
      else if (kind === 'endif') stack.pop();
      else {
        const last = stack.pop() ?? '';
        stack.push(kind === 'else' ? `!(${last})` : condition.trim());
      }
    }
    return [...stack];
  });
};

/** Where `type` is declared in ios/ZeroShared, with the conditions around it; undefined if it is not there. */
const declaration = (type: string): {file: string; conditions: string[]} | undefined => {
  for (const file of sharedFiles) {
    const source = fs.readFileSync(path.join(sharedDir, file), 'utf8');
    const lines = source.split('\n');
    const at = lines.findIndex(line => new RegExp(`^\\s*struct ${type}\\b`).test(line));
    if (at >= 0) return {file, conditions: conditionsByLine(source)[at] ?? []};
  }
  return undefined;
};

/** SWIFT_ACTIVE_COMPILATION_CONDITIONS of every build configuration whose bundle id ends in `suffix`. */
const conditionsOfTarget = (bundleIdSuffix: string): string[] => {
  const project = read('ios', 'zero.xcodeproj', 'project.pbxproj');
  return [...project.matchAll(/isa = XCBuildConfiguration;[^{]*?buildSettings = \{([\s\S]*?)\n\t\t\t\};/g)]
    .map(([, settings]) => settings ?? '')
    .filter(settings => settings.includes(`PRODUCT_BUNDLE_IDENTIFIER = "$(ZERO_BUNDLE_ID)${bundleIdSuffix}";`))
    .map(settings => /SWIFT_ACTIVE_COMPILATION_CONDITIONS = "?([^";]*)"?;/.exec(settings)?.[1] ?? '');
};

it('ZeroShortcuts offers intents (the parser found them)', () => {
  expect(shortcutIntents.length).toBeGreaterThanOrEqual(5);
});

it.each(shortcutIntents)('%s is compiled out of the widget extension', intent => {
  const found = declaration(intent);
  if (found) {
    expect(found.conditions).toContain('!ZERO_WIDGET');
    return;
  }
  // Not shared: then it must be declared in the app's own folder (ios/zero/Intents).
  expect(read('ios', 'zero', 'Intents', 'ZeroShortcuts.swift')).toMatch(new RegExp(`struct ${intent}\\b`));
});

it('only the widget target defines ZERO_WIDGET, in every configuration', () => {
  const widget = conditionsOfTarget('.widget');
  const app = conditionsOfTarget('');
  expect(widget).toHaveLength(2);
  widget.forEach(conditions => expect(conditions.split(/\s+/)).toContain('ZERO_WIDGET'));
  expect(app).toHaveLength(2);
  app.forEach(conditions => expect(conditions.split(/\s+/)).not.toContain('ZERO_WIDGET'));
});

it('the widget sources use none of the shortcut intents', () => {
  const widgetDir = fromRoot('ios', 'ZeroWidget');
  const widgetSource = fs
    .readdirSync(widgetDir)
    .filter(file => file.endsWith('.swift'))
    .map(file => fs.readFileSync(path.join(widgetDir, file), 'utf8'))
    .join('\n');
  shortcutIntents.forEach(intent => expect(widgetSource).not.toMatch(new RegExp(`\\b${intent}\\b`)));
});
