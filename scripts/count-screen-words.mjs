#!/usr/bin/env node
/**
 * Word load per screen (design audit 2026-12, Phase 7, P5 §6.1 method). Reads
 * uiautomator XML dumps and counts the words a person meets on one capture:
 *
 *   - the `text` and `content-desc` of every visible node (a box with area),
 *     each distinct string once;
 *   - a word is a token with a letter in it, so figures (₹1,200, 12%, −₹500)
 *     and figure-only strings never count;
 *   - a label that only repeats strings already on screen (a row's spoken
 *     "Netflix, ₹199" over its own "Netflix" and "₹199") adds only what it
 *     says beyond them;
 *   - the tab bar (a row of four or more equal clickable boxes along the
 *     bottom) and the system bars are left out.
 *
 * Each capture is classified by its file name (the map below) and judged on
 * its budget: tab roots 35 words, forms 20, sheets 30. A capture no class
 * names (a detail screen, a dialog, onboarding) is counted with --all but has
 * no budget.
 *
 * Node only, no dependencies. Prints one line per capture over budget (file,
 * count, budget) and exits 1 when there is any. Not part of `bun run check`:
 * it needs device captures.
 *
 *   node scripts/count-screen-words.mjs references/design-audit-2026-12/screens/android/light
 *   node scripts/count-screen-words.mjs --all <dir or .xml> …   (every capture, with or without a budget)
 */
import fs from 'node:fs';
import path from 'node:path';

/** Budgets by class (P5 §6.1, design audit 2026-12). */
export const BUDGETS = {tab: 35, form: 20, sheet: 30};

/**
 * File name (without the leading number and .xml) → class. First match wins,
 * so sheets and pickers opened over a tab are judged as sheets.
 */
export const CLASSES = [
  ['sheet', /-sheet(-|$)|picker|^date-picker$/],
  [
    'form',
    /^(add-|edit-|account-add-|account-edit$|rule-new|rule-edit|transfer|settle|reconcile|refund$|update-value$|fontscale13-add-spent$|onboarding-name)/,
  ],
  [
    'tab',
    /^(home(-2|-empty-month|-past-month|-coming-up)?|fontscale13-(home|money)|reports(-\d+|-empty-month)?|money(-\d+)?|debts(-\d+|-one-person)?|categories(-expense|-income)?)$/,
  ],
];

const SYSTEM_PACKAGES = new Set(['com.android.systemui']);

/** "name" of a capture: `21-home-coming-up.xml` → `home-coming-up`. */
export const screenName = file => path.basename(file, '.xml').replace(/^\d+-/, '');

export const classOf = file => {
  const name = screenName(file);
  const hit = CLASSES.find(([, pattern]) => pattern.test(name));
  return hit ? hit[0] : undefined;
};

const decode = value =>
  value
    .replace(/&#10;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const nodesOf = xml =>
  [...xml.matchAll(/<node\s([^>]*?)\/?>/g)].map(match => {
    const attrs = Object.fromEntries(
      [...(match[1] ?? '').matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, decode(value ?? '')]),
    );
    const [x1, y1, x2, y2] = (attrs.bounds?.match(/-?\d+/g) ?? ['0', '0', '0', '0']).map(Number);
    return {attrs, box: {x1, y1, x2, y2}};
  });

/** Top of the tab bar: four or more clickable boxes of one size on one line, in the bottom quarter. */
const tabBarTop = (nodes, screenBottom) => {
  const rows = new Map();
  for (const {attrs, box} of nodes) {
    if (attrs.clickable !== 'true' || box.y1 < screenBottom * 0.75) {
      continue;
    }
    const key = `${box.y1}:${box.y2}:${box.x2 - box.x1}`;
    rows.set(key, (rows.get(key) ?? 0) + 1);
  }
  const tops = [...rows.entries()].filter(([, count]) => count >= 4).map(([key]) => Number(key.split(':')[0]));
  return tops.length > 0 ? Math.min(...tops) : Infinity;
};

const wordsOf = text => text.split(/[\s,·:;/|()]+/).filter(token => /\p{L}/u.test(token));

/** The words on one capture: distinct strings, each label counted only for what it adds. */
export const countWords = xml => {
  const nodes = nodesOf(xml);
  const screenBottom = Math.max(0, ...nodes.map(({box}) => box.y2));
  const barTop = tabBarTop(nodes, screenBottom);
  const strings = new Set();
  for (const {attrs, box} of nodes) {
    const visible = box.x2 > box.x1 && box.y2 > box.y1 && box.y1 < barTop;
    if (!visible || SYSTEM_PACKAGES.has(attrs.package)) {
      continue;
    }
    for (const value of [attrs.text, attrs['content-desc']]) {
      const clean = (value ?? '').replace(/\s+/g, ' ').trim();
      if (clean && wordsOf(clean).length > 0) {
        strings.add(clean);
      }
    }
  }
  // Shortest first: a longer label is reduced by the strings it repeats.
  const sorted = [...strings].sort((a, b) => a.length - b.length);
  let count = 0;
  sorted.forEach((value, index) => {
    let rest = value;
    for (const shorter of sorted.slice(0, index)) {
      // Whole words only: "Add" does not take a bite out of "Address".
      const escaped = shorter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      rest = rest.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'gu'), ' ');
    }
    count += wordsOf(rest).length;
  });
  return count;
};

const capturesIn = target =>
  fs.statSync(target).isDirectory()
    ? fs
        .readdirSync(target, {withFileTypes: true})
        .flatMap(entry => capturesIn(path.join(target, entry.name)))
        .sort()
    : target.endsWith('.xml')
      ? [target]
      : [];

const main = argv => {
  const all = argv.includes('--all');
  const targets = argv.filter(arg => arg !== '--all');
  if (targets.length === 0) {
    process.stderr.write('usage: count-screen-words.mjs [--all] <dir or .xml> …\n');
    return 2;
  }
  let over = 0;
  let judged = 0;
  for (const file of targets.flatMap(capturesIn)) {
    const kind = classOf(file);
    const budget = kind ? BUDGETS[kind] : undefined;
    const count = countWords(fs.readFileSync(file, 'utf8'));
    judged += budget === undefined ? 0 : 1;
    if (budget !== undefined && count > budget) {
      over += 1;
      process.stdout.write(`${file}\t${count}\t${budget}\n`);
    } else if (all) {
      process.stdout.write(`${file}\t${count}\t${budget ?? '-'}\n`);
    }
  }
  process.stdout.write(`count-screen-words: ${over} over budget of ${judged} judged\n`);
  return over > 0 ? 1 : 0;
};

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  process.exitCode = main(process.argv.slice(2));
}
