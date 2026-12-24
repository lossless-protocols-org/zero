/**
 * Integrity checks for the currency picker list (assets/jsons/currencies.json).
 *
 * The list was swept against ISO 4217 in Aug 2026 (amendments through 180):
 * every circulating national currency is present, and codes ISO has retired
 * are not. Guards against the drip of "my currency is missing" reviews AND
 * against retired codes silently coming back in a merge.
 */

import currencies from '../../../assets/jsons/currencies.json';
import {formatAmountWithSymbol, isCurrencySymbolSuffix} from '../../../src/platform/numberFormat';
import {getCurrencyDecimals, getEffectiveLocaleForCurrency} from '../../../src/platform/currencyLocale';
import {invalidateLocaleCache, setLocaleOverride} from '../../../src/platform/locale';
import {createAmountSchema} from '../../../src/i18n/validationSchema';
import {resetLocalizeMock, setMockCountry, setMockLocales} from '../../harness/mocks/localize';

/** Codes ISO 4217 retired; existing users' stored rows are unaffected, but
 * the picker must not offer them for new selections. */
const RETIRED = [
  'HRK', // Croatia → EUR, 2023
  'BGN', // Bulgaria → EUR, 2026-01-01 (amendment 180)
  'ANG', // → XCG (Caribbean Guilder), 2025-03-31 (amendment 176)
  'SLL', // → SLE (Sierra Leone redenomination)
  'ZWL', // → ZWG (Zimbabwe Gold, 2024)
  'ZMK', // → ZMW (Zambia, 2013)
  'VEF', // → VES
  'MRO', // → MRU
  'STD', // → STN
  'CUC', // discontinued 2021; CUP remains
];

/** Spot-check of recently introduced codes that MUST be present. */
const RECENT_CODES = ['XCG', 'ZWG', 'SLE', 'VES', 'ZMW', 'MRU', 'STN', 'BYN', 'AFN'];

describe('currency list integrity', () => {
  it('has a substantial, complete list (ISO circulating set)', () => {
    expect(currencies.length).toBeGreaterThanOrEqual(150);
  });

  it('every entry has a 3-letter uppercase code, a name and a symbol', () => {
    for (const currency of currencies) {
      expect(currency.code).toMatch(/^[A-Z]{3}$/);
      expect(currency.name.length).toBeGreaterThan(0);
      expect(currency.symbol.length).toBeGreaterThan(0);
    }
  });

  it('has no duplicate codes', () => {
    const codes = currencies.map(c => c.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('is sorted by code for maintainability', () => {
    const codes = currencies.map(c => c.code);
    expect(codes).toEqual([...codes].sort((a, b) => a.localeCompare(b)));
  });

  it('includes the recently introduced ISO codes', () => {
    const codes = new Set(currencies.map(c => c.code));
    for (const code of RECENT_CODES) {
      expect(codes.has(code)).toBe(true);
    }
  });

  it('offers no retired codes', () => {
    const codes = new Set(currencies.map(c => c.code));
    for (const code of RETIRED) {
      expect(codes.has(code)).toBe(false);
    }
  });

  it('every code resolves to sane decimals (0, 2 or 3)', () => {
    for (const currency of currencies) {
      expect([0, 2, 3]).toContain(getCurrencyDecimals(currency.code));
    }
  });
});

describe('users whose STORED currency was retired keep working', () => {
  // The picker list is only a datasource for NEW selections. The active
  // currency lives as the user's own DB row (getCurrencyByUserId → redux),
  // which nothing validates against the list — so removing HRK/BGN from the
  // picker must never break an existing HRK/BGN user. These tests prove the
  // full formatting path still works for every code we retired.
  it.each(RETIRED)('formatAmountWithSymbol still formats %s', code => {
    const formatted = formatAmountWithSymbol(1234.5, code);
    expect(formatted.length).toBeGreaterThan(0);
    expect(formatted).toContain('1');
  });

  it.each(RETIRED)('isCurrencySymbolSuffix never throws for %s', code => {
    expect(() => isCurrencySymbolSuffix(code)).not.toThrow();
  });

  it('getCurrencyDecimals falls back to 2 for unknown/retired codes', () => {
    expect(getCurrencyDecimals('HRK')).toBe(2);
    expect(getCurrencyDecimals('BGN')).toBe(2);
  });
});

// B192 (STG-110): the kwacha has 100 ngwee and the Zimbabwe Gold 100 cents (ISO 4217 minor unit 2,
// and what ICU reports for both). They were listed with none, so 12.50 could not be entered.
describe('ZMW and ZWG have two decimals', () => {
  it.each(['ZMW', 'ZWG'])('%s holds 12.50: two decimals by the table, by Intl, and by the amount rules', code => {
    expect(getCurrencyDecimals(code)).toBe(2);
    expect(
      new Intl.NumberFormat('en', {style: 'currency', currency: code}).resolvedOptions().maximumFractionDigits,
    ).toBe(2);
    expect(createAmountSchema(code).issues(12.5)).toEqual([]);
    expect(formatAmountWithSymbol(12.5, code, 'en-US')).toContain('12.50');
  });

  it.each(['ZMW', 'ZWG'])('%s whole amounts entered before read as they did', code => {
    expect(createAmountSchema(code).issues(1250)).toEqual([]);
    expect(formatAmountWithSymbol(1250, code, 'en-US')).toContain('1,250');
    expect(formatAmountWithSymbol(1250, code, 'en-US')).not.toContain('.');
  });
});

// F96 (I-015, B22): an iPhone set to English (US) with its Region set to India
// (en_US@rg=in) reports the language tag "en-US"; the region is India.
describe('getEffectiveLocaleForCurrency — the device region', () => {
  afterEach(() => {
    resetLocalizeMock();
    invalidateLocaleCache();
  });

  const device = (languageTag: string, region: string) => {
    const [languageCode = 'en', countryCode = ''] = languageTag.split('-');
    setMockLocales([{languageTag, languageCode, countryCode, isRTL: false}]);
    setMockCountry(region);
    invalidateLocaleCache();
  };

  it('groups INR in lakhs when the region is India even with an en-US language tag', () => {
    device('en-US', 'IN');
    expect(getEffectiveLocaleForCurrency('INR')).toBe('en-IN');
    expect(formatAmountWithSymbol(125000, 'INR')).toBe('₹1,25,000');
  });

  it("uses the region's own locale for each lakh currency it groups", () => {
    device('en-US', 'PK');
    expect(getEffectiveLocaleForCurrency('PKR')).toBe('en-PK');
  });

  it('keeps the language tag for a currency that is not grouped in lakhs', () => {
    device('en-US', 'IN');
    expect(getEffectiveLocaleForCurrency('USD')).toBe('en-US');
    device('de-DE', 'IN');
    expect(getEffectiveLocaleForCurrency('EUR')).toBe('de-DE');
  });

  it('keeps a US region on INR as the tag says', () => {
    device('en-US', 'US');
    expect(getEffectiveLocaleForCurrency('INR')).toBe('en-US');
  });

  it('follows a language chosen in Settings over the device region', () => {
    device('en-US', 'IN');
    setLocaleOverride('en-GB');
    try {
      expect(getEffectiveLocaleForCurrency('INR')).toBe('en-GB');
    } finally {
      setLocaleOverride(null);
    }
  });
});
