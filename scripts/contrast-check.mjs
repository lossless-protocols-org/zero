#!/usr/bin/env node
/**
 * WCAG contrast of the colour pairs the app actually draws (M31, v2.7.1),
 * read from the theme tokens in src/ui/context/ThemeContext.tsx, for both
 * themes. Text needs 4.5:1, UI parts (icons, borders, focus) 3:1.
 *
 * Usage: bun run contrast   (node scripts/contrast-check.mjs)
 * Exits 1 on any failure not in ACCEPTED, and on an ACCEPTED pair that now
 * passes (so the list cannot go stale).
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src/ui/context/ThemeContext.tsx'), 'utf8');

const readTheme = name => {
  const block = new RegExp(`const ${name}: ThemeColors = \\{([\\s\\S]*?)\\};`).exec(source);
  if (!block) {
    throw new Error(`contrast-check: ${name} not found in ThemeContext.tsx`);
  }
  return Object.fromEntries([...block[1].matchAll(/(\w+):\s*'(#[0-9A-Fa-f]{6})'/g)].map(m => [m[1], m[2]]));
};

// A planned row's hatch (src/ui/atoms/Hatch.tsx): its ink token and opacity, read from the source so
// the check follows the code. A stripe is the hatch's farthest point from the card's own colour.
const hatchSource = fs.readFileSync(path.join(root, 'src/ui/atoms/Hatch.tsx'), 'utf8');
const HATCH_INK = /PLANNED_HATCH_INK = '(\w+)'/.exec(hatchSource)?.[1];
const HATCH_OPACITY = Number(/PLANNED_HATCH_OPACITY = ([\d.]+)/.exec(hatchSource)?.[1]);
// A planned row with a colour (its category's, a move's) draws the hatch in that colour. The worst
// case is checked: every palette colour, and black and white for colours from older backups.
const TINT_OPACITY = Number(/PLANNED_TINT_OPACITY = ([\d.]+)/.exec(hatchSource)?.[1]);
const TINTS = [
  ...Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'assets/jsons/categoryColors.json'), 'utf8'))),
  '#000000',
  '#FFFFFF',
];
if (!HATCH_INK || !(HATCH_OPACITY > 0) || !(TINT_OPACITY > 0)) {
  throw new Error('contrast-check: PLANNED_HATCH_INK / PLANNED_HATCH_OPACITY not found in Hatch.tsx');
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const channel = c => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
/** `fg` drawn at `alpha` over `bg`. */
const blend = (fg, bg, alpha) => fg.map((c, i) => Math.round(c * alpha + bg[i] * (1 - alpha)));
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [what, foreground token, background token, minimum, foreground opacity]
// Roles per the design audit's colour spec (B1 spec C): every text role on
// the page, a row (containerColor) and a card (secondaryAccent).
const SURFACES = [
  ['page', 'primaryBackground'],
  ['row', 'containerColor'],
  ['card', 'secondaryAccent'],
];
const TEXT_ROLES = [
  ['positive text (held, Kept)', 'positive'],
  ['owed text (below zero, you owe)', 'owed'],
  ['attention text (needs you, over budget)', 'attention'],
  ['danger text (removal verbs)', 'danger'],
];
const PAIRS = [
  ['body text on page', 'primaryText', 'primaryBackground', 4.5],
  ['secondary text on page', 'secondaryText', 'primaryBackground', 4.5],
  ['secondary text on card', 'secondaryText', 'secondaryAccent', 4.5],
  ...TEXT_ROLES.flatMap(([what, role]) =>
    SURFACES.map(([where, surface]) => [`${what} on ${where}`, role, surface, 4.5]),
  ),
  ['money-in amount on a row (positive on containerColor)', 'positive', 'containerColor', 4.5],
  ['label on danger (dialog confirm, danger button)', 'onDanger', 'danger', 4.5],
  ['label on positive fill (month pill, Undo)', 'onPositiveFill', 'positiveFill', 4.5],
  ['label on owed fill (Borrowing chip)', 'onDanger', 'owed', 4.5],
  ['label on attention fill (meter over budget)', 'onInk', 'attention', 4.5],
  ['label on ink (primary button, chosen chip)', 'onInk', 'primaryText', 4.5],
  ['label on a chip or secondary button', 'primaryText', 'controlFill', 4.5],
  ['label on a disabled button (WCAG-exempt, kept legible)', 'onDisabled', 'disabledFill', 4.0],
  ['hidden legend row text', 'primaryText', 'secondaryAccent', 4.5, 0.65],
  ['input border on page', 'inputBorder', 'primaryBackground', 3.0],
  ['input border on row', 'inputBorder', 'containerColor', 3.0],
  ['input border on card', 'inputBorder', 'secondaryAccent', 3.0],
  // NEW-13: an inactive onboarding carousel dot is a non-text indicator (it was 1.06:1 in light).
  ['onboarding carousel inactive dot on page', 'inputBorder', 'primaryBackground', 3.0],
  ['switch on (positive) on row', 'positive', 'containerColor', 3.0],
  // RP4: the Reports category share is ink on a neutral pill (the category colour on its tint failed).
  ['category share on its pill', 'primaryText', 'secondaryContainerColor', 4.5],
  // RP4, NEW-11: the heatmap's four solid steps. Each is told from the one before (an empty day first),
  // and the day's number reads on it: ink on the pale two, onPositiveFill on the deep two.
  ['heatmap step 1 from an empty day', 'heat1', 'secondaryAccent', 1.5],
  ['heatmap step 2 from step 1', 'heat2', 'heat1', 1.5],
  ['heatmap step 3 from step 2', 'heat3', 'heat2', 1.5],
  ['heatmap step 4 from step 3', 'heat4', 'heat3', 1.5],
  ['day number on heatmap step 1', 'primaryText', 'heat1', 4.5],
  ['day number on heatmap step 2', 'primaryText', 'heat2', 4.5],
  ['day number on heatmap step 3', 'onPositiveFill', 'heat3', 4.5],
  ['day number on heatmap step 4', 'onPositiveFill', 'heat4', 4.5],
  // Owner walk 2026-12-12 (Coming up r2): a planned row's words sit on its hatch. Only ink and quiet
  // text are drawn there (its figures are ink; the Needs you tag has its own fill). The role colours
  // are not: light positive on a stripe would be 4.3 (a row gives it 4.79), so keep them off it.
  ['body text on a planned row stripe', 'primaryText', 'plannedStripe', 4.5],
  ['secondary text on a planned row stripe', 'secondaryText', 'plannedStripe', 4.5],
  ['body text on the worst tinted planned stripe', 'primaryText', 'plannedTintWorst', 4.5],
  ['secondary text on the worst tinted planned stripe', 'secondaryText', 'plannedTintWorst', 4.5],
];

// Informational, non-text (warn only, never fails): a divider and a control
// fill must be told apart from the surface they sit on (X5).
const NON_TEXT = [
  ['divider on row', 'divider', 'containerColor', 1.15],
  ['control fill on row', 'controlFill', 'containerColor', 1.15],
  ['control fill on card (dialog Cancel)', 'controlFill', 'secondaryAccent', 1.15],
  // Subtle on purpose: the planned hatch is seen, but well under a divider's own line.
  ['planned row stripe on row', 'plannedStripe', 'containerColor', 1.05],
];

// Known failures, kept until fixed. May only shrink. Empty since the role
// tokens (design audit Phase 2) replaced the light accents used as text.
const ACCEPTED = new Set([]);

let failures = 0;
let unexpected = 0;
for (const theme of ['LightColors', 'DarkColors']) {
  const colors = readTheme(theme);
  // The stripe as drawn: the hatch ink at its opacity over a row's card.
  colors.plannedStripe =
    '#' +
    blend(rgb(colors[HATCH_INK]), rgb(colors.containerColor), HATCH_OPACITY)
      .map(c => c.toString(16).padStart(2, '0'))
      .join('');
  // The tinted stripe that leaves quiet text the least contrast (ink is darker or lighter still).
  const tinted = TINTS.map(tint => blend(rgb(tint), rgb(colors.containerColor), TINT_OPACITY));
  const worst = tinted.reduce((a, b) =>
    ratio(rgb(colors.secondaryText), b) < ratio(rgb(colors.secondaryText), a) ? b : a,
  );
  colors.plannedTintWorst = '#' + worst.map(c => c.toString(16).padStart(2, '0')).join('');
  console.log(
    `  (worst tinted stripe ${colors.plannedTintWorst}, from ${TINTS[tinted.indexOf(worst)]} at ${TINT_OPACITY})`,
  );
  console.log(theme);
  for (const [what, fgName, bgName, minimum, alpha = 1] of PAIRS) {
    if (!colors[fgName] || !colors[bgName]) {
      console.log(`  ?    ${what}: token ${colors[fgName] ? bgName : fgName} missing`);
      failures++;
      unexpected++;
      continue;
    }
    const bg = rgb(colors[bgName]);
    const fg = blend(rgb(colors[fgName]), bg, alpha);
    const value = ratio(fg, bg);
    const pass = value >= minimum;
    const accepted = ACCEPTED.has(`${theme}: ${what}`);
    if (!pass) failures++;
    if (pass === accepted) unexpected++;
    const mark = pass ? (accepted ? 'ok! ' : 'ok  ') : accepted ? 'known' : 'FAIL';
    console.log(`  ${mark.padEnd(5)} ${value.toFixed(2).padStart(5)} ≥ ${minimum}  ${what}`);
  }
  for (const [what, fgName, bgName, minimum] of NON_TEXT) {
    if (!colors[fgName] || !colors[bgName]) {
      console.log(`  ?    ${what}: token ${colors[fgName] ? bgName : fgName} missing`);
      failures++;
      unexpected++;
      continue;
    }
    const value = ratio(rgb(colors[fgName]), rgb(colors[bgName]));
    const mark = value >= minimum ? 'ok' : 'warn';
    console.log(`  ${mark.padEnd(5)} ${value.toFixed(2).padStart(5)} ≥ ${minimum}  ${what} (non-text, informational)`);
  }
}
console.log(`contrast-check: ${failures} below the minimum, ${unexpected} unexpected`);
if (unexpected > 0) {
  console.log('A new failure, or an accepted one that now passes ("ok!"): fix it or update ACCEPTED.');
}
process.exit(unexpected > 0 ? 1 : 0);
