/**
 * X22 / N36 (design audit 2026-12): one sentence-case and spelling rule for
 * every value in en.json.
 * - No ALL CAPS words, except the acronyms in ACRONYMS.
 * - Labels (titles, buttons, section labels, tabs: a value with no sentence
 *   punctuation) are sentence case: after the first word of each part, a
 *   capital is allowed only on a proper noun in PROPER_WORDS,
 *   or on a key in LABEL_EXCEPTIONS. Parts are split on "·", "−", "—", "–"
 *   and ":", so "Money in · Kept" is two labels.
 * - British spelling: the American forms in AMERICAN are denied.
 * Placeholders ({{x}}) are removed before the checks.
 */
import en from '../../../src/i18n/locales/en.json';

/** Acronyms and units that are written in capitals. */
const ACRONYMS: ReadonlySet<string> = new Set(['OK', 'PDF', 'CSV', 'ATM', 'SD', 'MB', 'JSON', 'GNU']);

/** Capitalised words allowed inside a label: brands and platforms (D-K: no "India" label is left). */
// 'Free' and 'Pro' are the two plans' names ("No net worth in Free"); Google Play and the App Store are the stores (U1).
const PROPER_WORDS: ReadonlySet<string> = new Set([
  'Pro',
  'Free',
  'GitHub',
  'Discord',
  'Drive',
  'Google',
  'Play',
  'App',
  'Store',
]);

/** Whole labels whose capitals are a proper name. */
const LABEL_EXCEPTIONS: ReadonlySet<string> = new Set([
  // Apple's own name for the on-device Files location.
  'autoBackup.volumeDevice',
  // A tab named by its title.
  'debts.addToDebts',
  // D-B caption: names the two figure lines above it ("Held", "Owed to you, net").
  'accounts.heldPlusOwedToYou',
  // ST1: names the Home tab ("the month Home shows").
  'settings.budgetSubtitleOtherMonth',
  // G-08: the subscription's store display name (handbook/blueprint/ZERO_3.0_PHASE0_KIT.md, "Display name").
  'pro.monthly',
  // The yearly subscription's store display name, beside the monthly one (pricing change 2026-12-13).
  'pro.yearly',
]);

const AMERICAN: readonly RegExp[] = [
  /\bcolors?\b/i,
  /personaliz/i,
  /\bfavorites?\b/i,
  /\bcancel(ed|ing)\b/i,
  /\bbehaviors?\b/i,
  /\bcenters?\b/i,
  /\b(analy|organi|customi|recogni|summari|prioriti|categori)z(e|ed|es|ing)\b/i,
  /\bcatalog\b/i,
];

/** Every string in the catalogue with its dotted key. */
const stringsOf = (node: unknown, path: string[] = []): [string, string][] => {
  if (typeof node === 'string') {
    return [[path.join('.'), node]];
  }
  if (node && typeof node === 'object') {
    return Object.entries(node).flatMap(([key, value]) => stringsOf(value, [...path, key]));
  }
  return [];
};

const ALL = stringsOf(en);
const plain = (text: string): string => text.replace(/\{\{[^}]*\}\}/g, ' ');

const isTitleCaseLabel = (key: string, text: string): boolean => {
  const value = plain(text);
  if (LABEL_EXCEPTIONS.has(key) || /[.!?]/.test(value)) {
    return false;
  }
  return value.split(/[·−—–:]/).some(part => {
    const words = part
      .trim()
      .split(/\s+/)
      .filter(word => /^[A-Za-z]/.test(word));
    return words.slice(1).some(word => /^[A-Z][a-z]/.test(word) && !PROPER_WORDS.has(word.replace(/\W+$/, '')));
  });
};

it('no value is ALL CAPS outside the acronym list', () => {
  const hits = ALL.filter(([, text]) => (plain(text).match(/\b[A-Z]{2,}\b/g) ?? []).some(word => !ACRONYMS.has(word)));
  expect(hits).toEqual([]);
});

it('labels are sentence case, not Title Case', () => {
  expect(ALL.filter(([key, text]) => isTitleCaseLabel(key, text))).toEqual([]);
});

it('spelling is British', () => {
  expect(ALL.filter(([, text]) => AMERICAN.some(pattern => pattern.test(text)))).toEqual([]);
});

it('the checks are not vacuous', () => {
  expect(ALL.length).toBeGreaterThan(1000);
  expect(isTitleCaseLabel('x', 'Add Transaction')).toBe(true);
  expect(isTitleCaseLabel('x', 'Money in {{a}} · Kept {{b}}')).toBe(false);
  expect(isTitleCaseLabel('x', 'Resume Pro')).toBe(false);
});
