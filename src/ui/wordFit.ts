import type {ReactNode} from 'react';

/**
 * E-11 (W8 iOS, AX5): a word wider than its line is broken inside itself ("Transport|ation",
 * "Personalisati|on"). zero's face is monospaced, so a word's width is known from its length:
 * every glyph of Google Sans Code is 1200 of 2000 units wide (assets/fonts, hmtx), 0.6 em.
 */
const MONO_ADVANCE_EM = 0.6;

/** From this text size a text watches whether its longest word fits (useLargeText's 1.3). */
export const WORD_FIT_FROM = 1.3;

/**
 * Scripts written without spaces (Chinese, Japanese, Thai, Lao, Khmer, Myanmar) break between
 * characters by their own rules: a run of them is not one word, so it is never measured.
 */
const NO_SPACE_SCRIPT = /[฀-໿က-႟ក-៿぀-ヿ㐀-鿿豈-﫿]/;

/**
 * The letters zero's face draws itself (Basic Latin, Latin-1, Latin Extended-A: its cmap). Any
 * other letter (Cyrillic, Greek, Arabic, Hebrew, Devanagari, "₹") comes from a narrower fallback
 * face, so 0.6 em would overstate the word, and a text sized by its own words would shrink step by
 * step to 1× (final review M2). A word with one of them is left to the platform's own breaking.
 */
const APP_FACE_WORD = /^[\u0020-\u007E\u00A0-\u017F]+$/;

/** The plain text of a Text's children: strings and numbers, or null when it holds anything else. */
export const plainText = (children: ReactNode): string | null => {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) {
    let text = '';
    // Array.isArray narrows a ReactNode to any[]: its items are ReactNodes, as React's children type says.
    for (const child of children as readonly ReactNode[]) {
      const part = plainText(child);
      if (part === null) {
        return null;
      }
      text += part;
    }
    return text;
  }
  return null;
};

/**
 * The length, in characters, of the longest piece of `text` the line cannot break inside: split
 * at spaces, and after a hyphen, a dash or a slash, where a line may also end.
 */
export const longestWordLength = (text: string): number => {
  let longest = 0;
  for (const word of text.replace(/([-‐–—/])/g, '$1 ').split(/\s+/)) {
    if (APP_FACE_WORD.test(word) && !NO_SPACE_SCRIPT.test(word)) {
      longest = Math.max(longest, Array.from(word).length);
    }
  }
  return longest;
};

/** A word of `length` characters at `fontSize`, scaled by `scale`, in points. */
export const wordWidth = (length: number, fontSize: number, scale: number): number =>
  length * MONO_ADVANCE_EM * fontSize * scale;

/**
 * The largest text-size multiplier at which a word of `length` characters fits `width`: never
 * below 1 (the size the app sets is the floor; `maxFontSizeMultiplier` cannot go under it).
 */
export const fitMultiplier = (length: number, fontSize: number, width: number): number =>
  Math.max(1, Math.floor((width / wordWidth(length, fontSize, 1)) * 100) / 100);
