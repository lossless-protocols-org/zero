/**
 * The app's type scale (design audit 2026-12, owner ruling D-A; B5 build
 * spec §0, X15, P4-C1). Six steps and nothing between them:
 * 32 hero figure / 24 tab title / 17 bar title / 15 rows / 13 labels /
 * 11 chart ticks and badges only. Size 10 is banned. `micro` is never used
 * for a sentence (more than three words).
 *
 * Text takes a step through `token` on PrimaryText and Amount. A TextInput or
 * an SVG label, which cannot use PrimaryText, takes `typeStyle(token)`.
 */
import type {TextStyle} from 'react-native';

export type FontWeight = 'regular' | 'medium' | 'semibold' | 'bold';

export type TypeToken = 'hero' | 'screenTitle' | 'barTitle' | 'body' | 'meta' | 'micro';

interface TypeStep {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly weight: FontWeight;
}

/** The face for each weight (Google Sans Code, bundled). */
export const FONTS: Readonly<Record<FontWeight, string>> = {
  regular: 'GoogleSansCode-Regular',
  medium: 'GoogleSansCode-Medium',
  semibold: 'GoogleSansCode-SemiBold',
  bold: 'GoogleSansCode-Bold',
};

/**
 * Every word in zero is Google Sans Code (owner walk 2026-12-12: the P4-F1
 * trial of the system font on Coming up was ruled out, "the font, nothing").
 * No screen draws words in another face.
 */
export const TYPE: Readonly<Record<TypeToken, TypeStep>> = {
  /** The one big figure of a screen (tabular through Amount). */
  hero: {fontSize: 32, lineHeight: 38, weight: 'bold'},
  /** A tab's own title. */
  screenTitle: {fontSize: 24, lineHeight: 30, weight: 'semibold'},
  /** A pushed screen's or a sheet's title. */
  barTitle: {fontSize: 17, lineHeight: 22, weight: 'semibold'},
  /** Rows and sentences. Amounts in rows are semibold (Amount's default). */
  body: {fontSize: 15, lineHeight: 20, weight: 'regular'},
  /** Labels, subtitles, section headings, errors. */
  meta: {fontSize: 13, lineHeight: 18, weight: 'regular'},
  /** Chart ticks and badges only; never a sentence. */
  micro: {fontSize: 11, lineHeight: 14, weight: 'medium'},
};

/** Bar and screen titles do not grow like content (HIG): they stop at 1.3× the OS text size. */
export const TITLE_FONT_CAP = 1.3;

/** The tokens that stop growing at TITLE_FONT_CAP. */
export const isTitleToken = (token: TypeToken): boolean => token === 'barTitle' || token === 'screenTitle';

/** A token as a plain style, for a TextInput or a chart label that cannot be a PrimaryText. */
export const typeStyle = (
  token: TypeToken,
  weight: FontWeight = TYPE[token].weight,
): Pick<TextStyle, 'fontSize' | 'lineHeight' | 'fontFamily'> => ({
  fontSize: TYPE[token].fontSize,
  lineHeight: TYPE[token].lineHeight,
  fontFamily: FONTS[weight],
});
