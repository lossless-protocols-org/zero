import {i18n} from '.';
import {formatNumber} from '../platform/numberFormat';
import {getCurrencyDecimals, getEffectiveLocaleForCurrency} from '../platform/currencyLocale';
import {largestAmount} from '../domain/amountExpression';

/**
 * The rules one form field's value must meet, with the message for each.
 *
 * These used to be zod schemas. zod is 525 KB of the 4.4 MB JS bundle (its
 * error messages in 40-odd languages alone are 298 KB) and was evaluated the
 * first time any form opened, the quick-add sheet included; the forms only
 * ever ran a chain of refinements. zod stays where it earns its size: a
 * backup's structure (data/backup/export/validate.ts), audit 2026-11-08 §8.5.
 *
 * Messages are functions, so `i18n.t` runs at validation time and follows a
 * language change; a string would freeze in whichever language was active
 * when this module first loaded.
 */
export interface FieldRules<T> {
  /**
   * Every rule the value breaks, in order; [] when it is valid. `field` is the
   * name the field shows on screen (its label), used by a message that names
   * the field (C24: "Note can be up to 50 characters."); each rule set has its
   * own fallback for a field with no label.
   */
  issues: (value: T, field?: string) => Array<{message: string}>;
  isValid: (value: T) => boolean;
}

type Rule<T> = readonly [holds: (value: T) => boolean, message: (field: string) => string];

const rules = <T>(fallbackField: () => string, ...list: ReadonlyArray<Rule<T>>): FieldRules<T> => ({
  issues: (value, field) =>
    list.filter(([holds]) => !holds(value)).map(([, message]) => ({message: message(field ?? fallbackField())})),
  isValid: value => list.every(([holds]) => holds(value)),
});

/** A rule set for a typed name: every rule sees the name without its outer spaces, as it is saved (B04). */
const trimmed = (list: FieldRules<string>): FieldRules<string> => ({
  issues: (value, field) => list.issues(value.trim(), field),
  isValid: value => list.isValid(value.trim()),
});

/** C24: one length message for every text field, in the words of the field the user sees. */
const upTo =
  (max: number) =>
  (field: string): string =>
    i18n.t('validation.maxLength', {field, max});

/**
 * Person/category names accept any script: letters (\p{L}) and combining
 * marks (\p{M}) plus spaces, apostrophes and hyphens. The previous
 * `[A-Za-z\s]` rejected José, हिंदी, Ольга and every non-Latin name.
 * An empty name breaks only the length rule (F69): the pattern holds on ''.
 * A category name needs at least one letter or number, so "-" alone is not one (F66).
 */
const NAME_PATTERN = /^[\p{L}\p{M}\s'-]*$/u;
const CATEGORY_PATTERN = /^[\p{L}\p{M}\p{N}\s'-]*$/u;
const HAS_LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

/** Was 18; raised for users whose category names are phrases (App Store, MohemadFaizan). */
const CATEGORY_NAME_MAX = 40;

const NAME_MAX = 50;
const TITLE_MAX = 25;
const NOTE_MAX = 50;

export const nameSchema = trimmed(
  rules<string>(
    () => i18n.t('validation.fieldName'),
    [value => NAME_PATTERN.test(value), () => i18n.t('validation.nameLettersOnly')],
    [value => value.length >= 3, () => i18n.t('validation.nameMinLength')],
    // Named as in the two messages above, not by the field's label: "Your name can be up to…" stood
    // beside "Name must be at least…" on Personalize (S-002).
    [value => value.length <= NAME_MAX, () => upTo(NAME_MAX)(i18n.t('validation.fieldName'))],
  ),
);

export const expenseSchema = rules<string>(
  () => i18n.t('validation.fieldTitle'),
  [value => value.trim().length >= 1, () => i18n.t('validation.descriptionRequired')],
  [value => value.length <= TITLE_MAX, upTo(TITLE_MAX)],
);

/**
 * A debt's description when it is edited (IOS-3, 2026-11-29): a lend or a
 * borrow made with Move needs no note (thesis), so its row may have none,
 * and editing it must not demand one. The length limit is the title's.
 */
export const optionalTitleSchema = rules<string>(
  () => i18n.t('validation.fieldTitle'),
  [value => value.length <= TITLE_MAX, upTo(TITLE_MAX)],
);

export const expenseDescriptionSchema = rules<string>(
  () => i18n.t('validation.fieldNote'),
  [value => value.length <= NOTE_MAX, upTo(NOTE_MAX)],
);

/**
 * Amount limits follow the currency, not a flat number.
 *
 * The old cap was 1,000,000 for everyone — fine in dollars, but a month's rent
 * in COP, VND, IDR or KRW is in the millions, and a car does not fit at all
 * (bug sheet: JaimeM, COP). The cap is 10^(9+decimals) major units, never
 * more than 10^11 (domain/amountExpression largestAmount): money is added as integers of 10⁻⁴
 * (numberUtils MONEY_SCALE), so one amount is at most 10^15 units and a sum
 * stays exact up to 2^53 ≈ 9×10^15 units, about 900 billion major units.
 * Without the ceiling a three-decimal currency (KWD, BHD, OMR) allowed 10^12,
 * i.e. 10^16 units, past 2^53 (audit 2026-11-08 §3.6).
 * Decimals are limited to what the currency actually has (0 for JPY/KRW/VND/
 * COP, 3 for KWD/BHD, 2 otherwise), so "¥12.5" cannot be stored.
 */
interface AmountLimits {
  /** Smallest positive amount: one minor unit. */
  min: number;
  max: number;
  decimals: number;
}

/** A currency's amount bounds (BudgetSheet now validates through AmountInput, X9). @internal test */
export const getAmountLimits = (currencyCode?: string): AmountLimits => {
  const decimals = getCurrencyDecimals(currencyCode);
  // The calculator's "too large" reads the same cap (F52).
  return {decimals, min: Math.pow(10, -decimals), max: largestAmount(decimals)};
};

const hasAtMostDecimals = (value: number, decimals: number): boolean => {
  const factor = Math.pow(10, decimals);
  const scaled = value * factor;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
};

/**
 * A value that is not a finite number (an empty field, "abc", NaN, Infinity)
 * breaks only the first rule: one message, the minimum, rather than four.
 */
export const createAmountSchema = (currencyCode?: string): FieldRules<number> => {
  const {min, max, decimals} = getAmountLimits(currencyCode);
  // The limits are written the way the currency's amounts are (F96: ₹ in lakhs on an India-region phone).
  const locale = () => getEffectiveLocaleForCurrency(currencyCode);
  const belowMin = () =>
    i18n.t('validation.amountMin', {min: formatNumber(min, {locale: locale(), maximumFractionDigits: decimals})});
  const amount = () => '';
  const finite = rules<number>(amount, [value => Number.isFinite(value) && value >= min, belowMin]);
  const bounds = rules<number>(
    amount,
    [
      value => value <= max,
      () => i18n.t('validation.amountMax', {max: formatNumber(max, {locale: locale(), maximumFractionDigits: 0})}),
    ],
    [
      value => hasAtMostDecimals(value, decimals),
      () => i18n.t('validation.amountDecimals', {count: decimals, code: (currencyCode ?? '').toUpperCase()}),
    ],
  );
  return {
    issues: value => (finite.isValid(value) ? bounds.issues(value) : finite.issues(value)),
    isValid: value => finite.isValid(value) && bounds.isValid(value),
  };
};

/** Currency-agnostic default (2 decimals). Screens should prefer createAmountSchema(code). @internal test */
export const expenseAmountSchema = createAmountSchema();

export const categorySchema = trimmed(
  rules<string>(
    () => i18n.t('category.nameLabel'),
    [
      value => CATEGORY_PATTERN.test(value) && (value === '' || HAS_LETTER_OR_NUMBER.test(value)),
      () => i18n.t('validation.categoryLettersOnly'),
    ],
    [value => value.length >= 1, () => i18n.t('validation.categoryMinLength')],
    [value => value.length <= CATEGORY_NAME_MAX, upTo(CATEGORY_NAME_MAX)],
  ),
);
