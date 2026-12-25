/**
 * Normalises what a user types into an amount field.
 *
 * Numeric keyboards follow the DEVICE locale, so in most of Europe, Latin
 * America and Indonesia the decimal key emits a COMMA. Every amount field in
 * the app then parses with `Number()`, which only understands a dot. Before
 * this existed the two inputs failed in different — and both bad — ways:
 *
 *   - AmountInput (expenses, debts) passed the comma through, so `Number()`
 *     returned NaN and Save stayed disabled with a message about the minimum
 *     amount. The user could not enter a decimal amount at all.
 *   - BudgetSheet stripped every character outside [0-9.], so `12,50` became
 *     `1250` — a silent 100x error in a budget, with nothing on screen to
 *     suggest anything had happened.
 *
 * Converting at input time rather than at parse time is deliberate: the user
 * SEES `12.50` appear as they type, so there is never a gap between what is
 * displayed and what will be stored. Nothing is silently reinterpreted.
 *
 * Grouping separators are not accepted. A field like this is typed digit by
 * digit; treating a comma as "thousands" here is what would make `12,50`
 * ambiguous, and guessing wrong means storing the wrong amount. A PASTED
 * amount that holds one is refused in words (amountEditProblem, E-02).
 *
 * Digits from any keypad are read (E-01): zero is global, and an Arabic,
 * Persian or Hindi keypad sends its own digits, which RN passes through.
 */

/** The Arabic decimal mark (U+066B): always a decimal point, never a group mark. */
const ARABIC_DECIMAL = '\u066b';
/** The Arabic thousands separator (U+066C): always a group mark. */
const ARABIC_GROUP = '\u066c';
/**
 * Other scripts' comma and full stop: the Arabic comma, the full-width comma and full stop, the
 * ideographic full stop. They mean what "," and "." mean here, and must never just be dropped:
 * 12\u060c5, typed on an Arabic keyboard, was read as 125 (E-01, iOS simulator, 2026-12-24).
 */
const COMMAS = /[\u060c\uff0c]/g;
const FULL_STOPS = /[\uff0e\u3002]/g;

// A regex LITERAL on purpose: Babel rewrites it into explicit ranges at build time, so Hermes
// never has to know \p (docs/digits-and-amounts.md). Never build this one with `new RegExp`.
const DECIMAL_DIGIT = /\p{Nd}/u;
const DECIMAL_DIGITS = /\p{Nd}/gu;

/**
 * The value of a Unicode decimal digit. Every script's digits are a run of ten in order from
 * its zero, and runs may touch (the mathematical digits), so: walk back to where the run of
 * digits starts, then count in tens. (The low nibble is NOT the value: Devanagari zero is U+0966.)
 */
const digitValue = (digit: string): number => {
  const codePoint = digit.codePointAt(0) ?? 0;
  let start = codePoint;
  while (start > 0 && DECIMAL_DIGIT.test(String.fromCodePoint(start - 1))) {
    start--;
  }
  return (codePoint - start) % 10;
};

/**
 * `text` with every decimal digit written 0-9, the Arabic decimal mark as a dot, and any
 * script's comma or full stop as "," or "." (E-01).
 * Latin text comes back as it is.
 */
export const toLatinDigits = (text: string): string =>
  text
    .replace(DECIMAL_DIGITS, digit => (digit >= '0' && digit <= '9' ? digit : String(digitValue(digit))))
    .split(ARABIC_DECIMAL)
    .join('.')
    .replace(COMMAS, ',')
    .replace(FULL_STOPS, '.');

/**
 * Keeps what can be part of an amount. The currency's decimals do not change
 * what was typed (F88, ruling A8; F82, ruling C23): a separator in a yen amount
 * or a third decimal in a rupee amount is KEPT, so "10.5" never becomes "105"
 * or "10", and the amount rules (createAmountSchema) say why it cannot be saved.
 */
export const normalizeAmountInput = (text: string, {allowNegative = false}: {allowNegative?: boolean} = {}): string => {
  if (allowNegative) {
    // A balance may be below zero (X11): one leading minus is kept, typed as '-' or '−'.
    const trimmed = text.trimStart();
    const negative = trimmed.startsWith('-') || trimmed.startsWith('−');
    return (negative ? '-' : '') + normalizeAmountInput(trimmed);
  }
  // Any comma the keyboard produced is a decimal separator in this context.
  const withDot = toLatinDigits(text).replace(/,/g, '.');
  const digitsAndDots = withDot.replace(/[^0-9.]/g, '');

  const firstDot = digitsAndDots.indexOf('.');
  if (firstDot === -1) {
    return digitsAndDots;
  }

  // Keep the first separator, drop any extras rather than rejecting the whole
  // edit — rejecting made the field appear frozen when a key was double-tapped.
  const head = digitsAndDots.slice(0, firstDot + 1);
  const tail = digitsAndDots.slice(firstDot + 1).replace(/\./g, '');
  return head + tail;
};

/**
 * The same, for a field that may hold an amount below zero (an account's
 * balance): one leading minus is kept, typed as '-' or '−'.
 */
export const normalizeSignedAmountInput = (text: string): string => normalizeAmountInput(text, {allowNegative: true});

/**
 * Text edited from a field's grouped display ("20,000" plus a typed "5")
 * without its grouping separator, so a grouping comma is never read as a
 * decimal point (X11). Only for text that came from the grouped display.
 */
export const withoutGrouping = (text: string, groupSeparator: string): string =>
  groupSeparator === '' ? text : text.split(groupSeparator).join('');

/** Why an edit to an amount field was not taken as typed: shown under the field, never silent. */
export type AmountEditProblem = 'groupMark' | 'markInWord' | 'unreadable';

/** What may stand between digits as a thousands separator besides "," and ".": spaces and apostrophes. */
const SPACE_OR_APOSTROPHE = /[\s'\u2019]/;
const OPERATOR_KEYS = /[+\-\u2212\u2013*xX\u00d7/\u00f7]/;

/** Everything that is not a digit, a mark, or what may group digits: signs, letters, brackets. */
const NOT_OF_A_FIGURE = /[^0-9.,\s'\u2019]/g;

/**
 * True when the one edit put a "," or "." where `previous` had none: into digits already
 * there ("1234" to "1,234"), which is how a paste over the same digits looks. Judged by shape
 * like a paste; a mark typed at the end of what is there is never group-shaped.
 */
const putsMarkIn = (text: string, previous: string): boolean => {
  if (text.length < previous.length) {
    return false;
  }
  let at = 0;
  while (at < previous.length && text[at] === previous[at]) {
    at++;
  }
  const put = (text[at] ?? '').replace(COMMAS, ',').replace(FULL_STOPS, '.');
  return put === ',' || put === '.';
};

/**
 * True when a "," or "." in one pasted number touches a letter or sign ("Rs.500", "INR.250"),
 * or is the first thing left once those are gone ("Rs .500"): that mark belongs to the word,
 * so reading it as a decimal point would save "Rs.500" as 0.50 (final review, finding 1).
 * A leading minus is part of the figure, not a word.
 */
const hasMarkInWord = (number: string): boolean => {
  const body = number.trim().replace(/^[-\u2212]/, '');
  const word = body.replace(/[0-9.,\s'\u2019]/g, '');
  if (word === '') {
    return false;
  }
  if (/[^0-9.,\s'\u2019][.,]|[.,][^0-9.,\s'\u2019]/.test(body)) {
    return true;
  }
  return /^[.,]/.test(body.replace(NOT_OF_A_FIGURE, '').trim());
};

/** True when one pasted number is written with a thousands separator, or may be. */
const isGrouped = (number: string): boolean => {
  const body = number.trim();
  if (SPACE_OR_APOSTROPHE.test(body)) {
    return true;
  }
  const marks = [...body].filter(c => c === ',' || c === '.');
  if (marks.length > 1) {
    // Two kinds ("1,234.50"), or one kind twice ("1,234,567"): at least one of them groups.
    return true;
  }
  const mark = marks[0];
  if (mark === undefined) {
    return false;
  }
  // One mark, then exactly three digits, after one to three digits that do not start with zero:
  // "1,234" is one thousand in most of the world and 1.234 dinar. Not guessed (E-02).
  const [head = '', tail = ''] = body.split(mark);
  return /^[1-9]\d{0,2}$/.test(head) && /^\d{3}$/.test(tail);
};

/**
 * One key on `previous` that put no mark in: judged as typed, not by shape. `previous` is what the
 * native field held: the shown text, or (keys faster than the field redraws, E-02) the text the key
 * before left; AmountInput tries both. Never the shown text with its "." read back as ",": a paste
 * of "1,234" over "1.23" would pass as one key and save 1.234 dinar (final review M1).
 */
const isOneKey = (text: string, previous: string): boolean =>
  isOneEditFrom(text, previous) && !putsMarkIn(text, previous);

/**
 * What is wrong with an edit that turned `previous` (what the field showed) into `text`, or
 * null. Checked BEFORE the text is normalised, since normalising is what loses the evidence.
 *
 * - 'groupMark' (E-02, owner decision 14): the text holds a thousands separator. Only a paste
 *   (more than one keystroke at once) is judged by shape, so "1.234" typed key by key in a
 *   three-decimal currency is an amount; the Arabic thousands separator is one however it came.
 *   The caller refuses the edit: no reading of it is safe.
 * - 'markInWord': a pasted "," or "." touches a word or sign ("Rs.500"); refused like 'groupMark'.
 * - 'unreadable' (E-01): a character that is neither a digit of any script nor a mark the
 *   field takes. The caller keeps what it can read and says so.
 */
export const amountEditProblem = (
  text: string,
  previous: string,
  {operators = false, allowNegative = false}: {operators?: boolean; allowNegative?: boolean} = {},
): AmountEditProblem | null => {
  if (text.includes(ARABIC_GROUP)) {
    return 'groupMark';
  }
  const latin = toLatinDigits(text);
  if (!isOneKey(text, previous)) {
    // The shape is judged on the figure alone: a currency sign, a bracket or letters attached to
    // "1,234" do not make its comma a decimal mark (review of Wave 2, finding 1).
    const parts = operators ? latin.split(OPERATOR_KEYS) : [latin];
    if (parts.some(hasMarkInWord)) {
      return 'markInWord';
    }
    if (parts.map(part => part.replace(NOT_OF_A_FIGURE, '')).some(isGrouped)) {
      return 'groupMark';
    }
  }
  let rest = latin.replace(/[0-9.,\s]/g, '');
  if (operators) {
    rest = rest.replace(new RegExp(OPERATOR_KEYS, 'g'), '');
  } else if (allowNegative) {
    rest = rest.replace(/^[-\u2212]/, '');
  }
  return rest === '' ? null : 'unreadable';
};

/** Why the amount as it stands cannot be stored: more decimals than the currency has. */
export type ExcessDecimalsProblem = 'groupMark' | 'decimals';

/**
 * The mark the user keyed for the decimal point the field now holds: "," or "." as typed, kept
 * across the keys after it, or null once no mark is left. `edit` is the field's text after one
 * edit, before normalising (which turns every "," into "."); `before` is what this said last time.
 */
export const markAsTyped = (edit: string, before: string | null): string | null => {
  const latin = toLatinDigits(edit);
  if (latin.includes(',')) {
    return ',';
  }
  if (!latin.includes('.')) {
    return null;
  }
  return before ?? '.';
};

/**
 * Why `text` (the field's normalised text, a sum included) cannot be stored with `decimals`
 * places, or null. Typed key by key, "1,234" in rupees became "1.234" with nothing said (W7, iOS
 * pass): each key is one edit, so no paste rule saw it, and the form says its decimals rule only
 * once the field is left. The text is kept as typed (never cut to "1.23", a thousand times off):
 * - 'groupMark': the mark was keyed as the thousands separator of `groupSeparator`'s locale, so
 *   it was most likely meant as one;
 * - 'decimals': otherwise, the currency's decimals are named.
 * A three-decimal currency's "1.234" is an amount (E-02, owner decision 14): nothing is said.
 */
export const excessDecimalsProblem = (
  text: string,
  decimals: number,
  typedMark: string | null,
  groupSeparator: string,
): ExcessDecimalsProblem | null => {
  const tooLong = text.split(/[^0-9.]/).some(figure => {
    const point = figure.indexOf('.');
    return point !== -1 && figure.length - point - 1 > decimals;
  });
  if (!tooLong) {
    return null;
  }
  return typedMark !== null && typedMark === groupSeparator ? 'groupMark' : 'decimals';
};

/** True when `text` is `from` with at most one character typed, deleted or replaced (one keystroke). */
export const isOneEditFrom = (text: string, from: string): boolean => {
  if (Math.abs(text.length - from.length) > 1) {
    return false;
  }
  let start = 0;
  while (start < text.length && start < from.length && text[start] === from[start]) {
    start++;
  }
  let endText = text.length;
  let endFrom = from.length;
  while (endText > start && endFrom > start && text[endText - 1] === from[endFrom - 1]) {
    endText--;
    endFrom--;
  }
  return endText - start <= 1 && endFrom - start <= 1;
};
