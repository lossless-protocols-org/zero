/**
 * X21 (design audit 2026-12) and rulings D-J / D-K: zero is global, so its
 * copy carries no India-only words (EMI, SIP), no real names or brands as
 * examples (Indranil, Biryani, Aroma's, Axis), and writes "e.g.", not "eg.".
 * Matched whole-word and case-sensitive, on every string value of en.json.
 * Phase 7 (D-K, D-J): "India" and the "Made with passion in India" footer
 * (N182) are gone, and the words D-J replaced stay replaced: "Unexplained"
 * (now Check gap) and "Add expense" (now Add spent, the app's noun).
 */
import en from '../../../src/i18n/locales/en.json';

const DENIED: readonly RegExp[] = [
  /\bEMIs?\b/,
  /\bSIPs?\b/,
  /Indranil/,
  /\beg\./,
  /Biryani/,
  /Aroma/,
  /\bAxis\b/,
  /\bIndia\b/,
  /passion/,
  /\bUnexplained\b/,
  /\bAdd expense\b/,
  // S-005 (run 2026-12-25): the app's word is "recurring entry"; "rule" is the code's, and the
  // delete dialog's "Delete rule" was the one place a user met it.
  /\brules?\b/i,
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

it('no string in en.json uses a denied word', () => {
  const hits = stringsOf(en).filter(([, text]) => DENIED.some(pattern => pattern.test(text)));
  expect(hits).toEqual([]);
});

it('the catalogue is read (the check is not vacuous)', () => {
  expect(stringsOf(en).length).toBeGreaterThan(1000);
});

// N146 (design audit 2026-12): a sentence names its subject once and then says "they" or "it";
// a placeholder said three times in one string reads as a form letter.
it('no string says the same placeholder more than twice', () => {
  const hits = stringsOf(en).filter(([, text]) => {
    const counts = new Map<string, number>();
    for (const [, name] of text.matchAll(/\{\{(\w+)/g)) {
      counts.set(String(name), (counts.get(String(name)) ?? 0) + 1);
    }
    return [...counts.values()].some(count => count > 2);
  });
  expect(hits.map(([key]) => key)).toEqual([]);
});
