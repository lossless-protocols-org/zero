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
 * ambiguous, and guessing wrong means storing the wrong amount.
 */
export const normalizeAmountInput = (
  text: string,
  /**
   * The currency's decimals. No longer used to change what was typed (F88, ruling A8; F82, ruling
   * C23): a separator in a yen amount or a third decimal in a rupee amount is KEPT, so "10.5" never
   * becomes "105" or "10", and the amount rules (createAmountSchema) say why it cannot be saved.
   * Kept in the signature for the callers that still pass it.
   */
  _maxDecimals?: number,
  {allowNegative = false}: {allowNegative?: boolean} = {},
): string => {
  if (allowNegative) {
    // A balance may be below zero (X11): one leading minus is kept, typed as '-' or '−'.
    const trimmed = text.trimStart();
    const negative = trimmed.startsWith('-') || trimmed.startsWith('−');
    return (negative ? '-' : '') + normalizeAmountInput(trimmed);
  }
  // Any comma the keyboard produced is a decimal separator in this context.
  const withDot = text.replace(/,/g, '.');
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
export const normalizeSignedAmountInput = (text: string, maxDecimals?: number): string =>
  normalizeAmountInput(text, maxDecimals, {allowNegative: true});

/**
 * Text edited from a field's grouped display ("20,000" plus a typed "5")
 * without its grouping separator, so a grouping comma is never read as a
 * decimal point (X11). Only for text that came from the grouped display.
 */
export const withoutGrouping = (text: string, groupSeparator: string): string =>
  groupSeparator === '' ? text : text.split(groupSeparator).join('');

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
