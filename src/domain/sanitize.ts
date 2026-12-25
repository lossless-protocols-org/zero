/**
 * Centralized data sanitization — single source of truth.
 * All services use this to clean values on read AND write.
 * Handles legacy poisoned data: "null", "", "undefined", null, undefined.
 */

const POISONED_VALUES = new Set(['null', 'undefined', '']);

export const sanitizeString = (val: string | null | undefined, fallback: string): string => {
  if (val == null || POISONED_VALUES.has(val)) {
    return fallback;
  }
  return val;
};

/**
 * A free-text label where '' is a real value: a person's heading, where '' means "no heading"
 * (shown as People). Only null, undefined and the "null"/"undefined" strings are damaged (F22).
 */
export const sanitizeLabel = (val: string | null | undefined, fallback: string): string =>
  val === '' ? val : sanitizeString(val, fallback);

export const isPoisonedValue = (val: string | null | undefined): boolean => {
  return val == null || POISONED_VALUES.has(val);
};

export const DEFAULTS = {
  icon: '',
  color: '#758595',
  type: 'Person', // a debtor with no heading of its own is listed as a person
} as const;
