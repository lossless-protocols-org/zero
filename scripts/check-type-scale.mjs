#!/usr/bin/env node
/**
 * The type-scale budget (design audit 2026-12, X15; B1 spec B). Text takes a
 * step of the scale through `token` (src/ui/typeScale.ts); spacing takes a
 * step of SPACE, never a percentage of the screen. This counts what is left
 * of the old way, in src/ and App.tsx:
 *
 *   - a numeric `size=` on <PrimaryText> or <Amount> (Icon sizes are not text);
 *   - a percentage spacing utility (`gs.mt5p`, `gs.pt10p`, `gs.bottom15p` …).
 *
 * Exits 1 when the count is above BUDGET. Lower BUDGET whenever a change
 * sweeps some away (each phase, the way check-no-read.mjs lists only what is
 * allowed); it never goes up. __tests__/arch/typeTokens.test.ts is the
 * per-file guard; this is the one number.
 *
 *   node scripts/check-type-scale.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

/** The count when last lowered: 447 when written, 366 after Phase 2 slice A swept src/ui and src/navigation; 16 after slice D dropped EmptyState's 30% offset. */
const BUDGET = 4;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const walk = dir =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const files = [...walk(path.join(root, 'src')), path.join(root, 'App.tsx')].filter(file => /\.tsx?$/.test(file));

/** An opening tag, attributes included (they may span lines; `=>` inside braces is skipped). */
const TOKENED_TAG = /<(PrimaryText|Amount)\b((?:[^>{]|\{(?:[^{}]|\{[^{}]*\})*\})*)>/g;
const NUMERIC_SIZE = /\bsize=\{\s*\d+(?:\.\d+)?\s*\}/g;
const PERCENT_SPACING = /\bgs\.(?:p[tblrxy]?|m[tblrxy]?|top|bottom|left|right)\d+p\b/g;

const found = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const lineOf = index => text.slice(0, index).split('\n').length;
  const relative = path.relative(root, file);
  for (const tag of text.matchAll(TOKENED_TAG)) {
    for (const size of tag[2].matchAll(NUMERIC_SIZE)) {
      found.push(`${relative}:${lineOf(tag.index + tag[1].length + 1 + size.index)} <${tag[1]} ${size[0]}>`);
    }
  }
  for (const use of text.matchAll(PERCENT_SPACING)) {
    found.push(`${relative}:${lineOf(use.index)} ${use[0]}`);
  }
}

const verbose = process.argv.includes('--list');
if (verbose) {
  console.log(found.join('\n'));
}
console.log(`check-type-scale: ${found.length} off the scale (budget ${BUDGET})`);
if (found.length > BUDGET) {
  if (!verbose) {
    console.log(found.slice(0, 20).join('\n'));
  }
  console.log('Above the budget: use a token (PrimaryText/Amount `token`, SPACE / gs.p16 …), not a number.');
  process.exit(1);
}
if (found.length < BUDGET) {
  console.log(`Below the budget: lower BUDGET in scripts/check-type-scale.mjs to ${found.length}.`);
}
