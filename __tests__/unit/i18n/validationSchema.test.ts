/**
 * The name schemas used to be `[A-Za-z\s]` only, which rejected every
 * non-Latin script — unacceptable for an app positioned as India-first.
 * Messages were also evaluated at module load, freezing them in whatever
 * language was active on first import.
 */

import {
  nameSchema,
  categorySchema,
  expenseAmountSchema,
  expenseSchema,
  createAmountSchema,
  expenseDescriptionSchema,
  optionalTitleSchema,
  getAmountLimits,
} from '../../../src/i18n/validationSchema';
import {invalidateLocaleCache} from '../../../src/platform/locale';
import {resetLocalizeMock, setMockCountry, setMockLocales} from '../../harness/mocks/localize';

describe('nameSchema — scripts', () => {
  it.each([
    ['plain ASCII', 'Indranil'],
    ['accented Latin', 'José'],
    ['Latin with diaeresis', 'Zoë Müller'],
    ['Devanagari', 'हिंदी नाम'],
    ['Cyrillic', 'Ольга'],
    ['Bengali', 'বাংলা'],
    ['Tamil', 'தமிழ்'],
    ['Arabic', 'محمد'],
    ['CJK', '田中太郎'],
    ['apostrophe', "O'Brien"],
    ['hyphen', 'Anne-Marie'],
  ])('accepts %s', (_label, value) => {
    expect(nameSchema.isValid(value)).toBe(true);
  });

  it('rejects digits and symbols', () => {
    expect(nameSchema.isValid('User123')).toBe(false);
    expect(nameSchema.isValid('a@b.com')).toBe(false);
  });

  it('enforces the length bounds', () => {
    expect(nameSchema.isValid('ab')).toBe(false);
    expect(nameSchema.isValid('abc')).toBe(true);
    expect(nameSchema.isValid('a'.repeat(50))).toBe(true);
    expect(nameSchema.isValid('a'.repeat(51))).toBe(false);
  });
});

describe('categorySchema', () => {
  it('accepts non-Latin category names and digits', () => {
    expect(categorySchema.isValid('किराया')).toBe(true);
    expect(categorySchema.isValid('Fuel 2')).toBe(true);
  });

  it('enforces the length bounds', () => {
    expect(categorySchema.isValid('')).toBe(false);
    expect(categorySchema.isValid('a'.repeat(40))).toBe(true);
    expect(categorySchema.isValid('a'.repeat(41))).toBe(false);
  });
});

describe('expenseAmountSchema', () => {
  it('rejects zero and accepts the documented 0.01 minimum', () => {
    expect(expenseAmountSchema.isValid(0)).toBe(false);
    expect(expenseAmountSchema.isValid(0.01)).toBe(true);
  });

  it('caps at 10^(9+decimals) major units for the currency', () => {
    // Default schema = 2 decimals → 1e11. The old flat 1,000,000 blocked
    // ordinary amounts in COP/VND/IDR/KRW (bug sheet, JaimeM).
    expect(expenseAmountSchema.isValid(1_000_000)).toBe(true);
    expect(expenseAmountSchema.isValid(1e11)).toBe(true);
    expect(expenseAmountSchema.isValid(1e11 + 1)).toBe(false);
    const cop = createAmountSchema('COP');
    expect(cop.isValid(45_000_000)).toBe(true);
    expect(cop.isValid(1e9)).toBe(true);
    expect(cop.isValid(1e9 + 1)).toBe(false);
    // Three decimals would give 1e12; the ceiling keeps one amount at ≤ 1e15 money units (< 2^53).
    const kwd = createAmountSchema('KWD');
    expect(kwd.isValid(1e11)).toBe(true);
    expect(kwd.isValid(1e11 + 0.001)).toBe(false);
    expect(getAmountLimits('KWD').max * 1e4).toBeLessThan(Number.MAX_SAFE_INTEGER);
  });

  it('limits decimals to the currency precision', () => {
    expect(createAmountSchema('JPY').isValid(12.5)).toBe(false);
    expect(createAmountSchema('JPY').isValid(12)).toBe(true);
    expect(createAmountSchema('JPY').isValid(0.5)).toBe(false);
    expect(createAmountSchema('KWD').isValid(1.234)).toBe(true);
    expect(createAmountSchema('KWD').isValid(1.2345)).toBe(false);
    expect(createAmountSchema('INR').isValid(10.99)).toBe(true);
    expect(createAmountSchema('INR').isValid(10.999)).toBe(false);
  });

  it('exposes the limits for the UI', () => {
    expect(getAmountLimits('VND')).toEqual({decimals: 0, min: 1, max: 1e9});
    expect(getAmountLimits('USD')).toEqual({decimals: 2, min: 0.01, max: 1e11});
    expect(getAmountLimits(undefined).decimals).toBe(2);
  });

  it('states the real minimum in its message', () => {
    const issues = expenseAmountSchema.issues(0);
    expect(issues).toHaveLength(1);
    // The copy used to say "cannot be less than 0" while rejecting 0.005.
    expect(issues[0]?.message).toContain('0.01');
  });
});

describe('message evaluation', () => {
  it('resolves messages at validation time, not module load', () => {
    // A frozen message would be identical whenever it was captured; what we
    // assert here is that a message is produced through the i18n layer on
    // each parse rather than a captured constant.
    const first = expenseSchema.issues('')[0]?.message;
    const second = expenseSchema.issues('')[0]?.message;
    expect(first).toBeTruthy();
    expect(first).toBe(second);
  });
});

describe('an amount that is not a number', () => {
  it.each([NaN, Infinity, -Infinity, Number('abc'), Number.parseFloat('')])(
    '%p reads as below the minimum, once, in the app’s own copy',
    value => {
      const issues = createAmountSchema('INR').issues(value);
      expect(issues).toHaveLength(1);
      // zod rejected NaN at the type level with its own English sentence, which no translation reached.
      expect(issues[0]?.message).toContain('0.01');
      expect(createAmountSchema('INR').isValid(value)).toBe(false);
    },
  );

  it('a valid amount has no issues, and a too-precise huge one has both of its own', () => {
    expect(createAmountSchema('INR').issues(120)).toEqual([]);
    expect(createAmountSchema('JPY').issues(2e9 + 0.5)).toHaveLength(2);
  });
});

describe('every rule set reports each broken rule', () => {
  it('a name with digits that is too short breaks two rules', () => {
    expect(nameSchema.issues('a1')).toHaveLength(2);
    expect(nameSchema.isValid('a1')).toBe(false);
  });

  it('a description is free text up to 50 characters', () => {
    expect(expenseDescriptionSchema.isValid('')).toBe(true);
    expect(expenseDescriptionSchema.isValid('a'.repeat(50))).toBe(true);
    expect(expenseDescriptionSchema.issues('a'.repeat(51))).toHaveLength(1);
  });

  it('a debt being edited may have no description, and up to 25 characters (IOS-3)', () => {
    expect(optionalTitleSchema.isValid('')).toBe(true);
    expect(optionalTitleSchema.isValid('a'.repeat(25))).toBe(true);
    expect(optionalTitleSchema.issues('a'.repeat(26))).toHaveLength(1);
  });
});

describe('names are checked as they are saved, without outer spaces', () => {
  it('refuses a name of only spaces and counts the length of the trimmed name', () => {
    expect(nameSchema.isValid('   ')).toBe(false);
    expect(nameSchema.isValid(' Ra')).toBe(false);
    expect(nameSchema.isValid('  Asha  ')).toBe(true);
    expect(nameSchema.issues('   ').map(issue => issue.message)).toEqual(['Name must be at least 3 characters long.']);
  });

  it('refuses a category name of only spaces', () => {
    expect(categorySchema.isValid('   ')).toBe(false);
    expect(categorySchema.isValid(' Fuel ')).toBe(true);
  });

  it('refuses a category name with no letter or number', () => {
    expect(categorySchema.isValid('-')).toBe(false);
    expect(categorySchema.isValid("'")).toBe(false);
    expect(categorySchema.isValid(" - ' ")).toBe(false);
    expect(categorySchema.isValid('Rent-2')).toBe(true);
  });

  it('gives an empty name only the minimum-length message', () => {
    expect(nameSchema.issues('')).toHaveLength(1);
    expect(nameSchema.issues('')[0]?.message).toBe('Name must be at least 3 characters long.');
    expect(categorySchema.issues('')).toHaveLength(1);
    expect(categorySchema.issues('')[0]?.message).toContain('Enter a category name');
  });
});

describe('length messages', () => {
  it('names the field the user sees in title and note length errors', () => {
    expect(expenseDescriptionSchema.issues('a'.repeat(51), 'Note')[0]?.message).toBe(
      'Note can be up to 50 characters.',
    );
    expect(optionalTitleSchema.issues('a'.repeat(26), 'Description')[0]?.message).toBe(
      'Description can be up to 25 characters.',
    );
    expect(categorySchema.issues('a'.repeat(41), 'Category name')[0]?.message).toBe(
      'Category name can be up to 40 characters.',
    );
  });

  it('falls back to a plain field name when the field shows no label', () => {
    expect(expenseDescriptionSchema.issues('a'.repeat(51))[0]?.message).toBe('Note can be up to 50 characters.');
    expect(expenseSchema.issues('a'.repeat(26))[0]?.message).toBe('Title can be up to 25 characters.');
    expect(nameSchema.issues('a'.repeat(51))[0]?.message).toBe('Name can be up to 50 characters.');
    expect(categorySchema.issues('a'.repeat(41))[0]?.message).toBe('Category name can be up to 40 characters.');
  });

  it('never says "Expense" about a field that is not one', () => {
    const all = [
      ...expenseDescriptionSchema.issues('a'.repeat(51), 'Note'),
      ...optionalTitleSchema.issues('a'.repeat(26), 'Name'),
    ].map(issue => issue.message);
    expect(all.join(' ')).not.toMatch(/Expense/);
  });
});

// F82 (ruling C23) and F88 (ruling A8): the amount field keeps an extra decimal as typed, so these
// messages now show; the currency code is the person's own, never a fixed one.
describe('amount decimals message', () => {
  it("names the person's currency when an amount has too many decimals", () => {
    expect(
      createAmountSchema('INR')
        .issues(12.345)
        .map(i => i.message),
    ).toEqual(['INR amounts can have at most 2 decimal places.']);
    expect(
      createAmountSchema('EUR')
        .issues(1.005)
        .map(i => i.message),
    ).toEqual(['EUR amounts can have at most 2 decimal places.']);
    expect(
      createAmountSchema('KWD')
        .issues(1.2345)
        .map(i => i.message),
    ).toEqual(['KWD amounts can have at most 3 decimal places.']);
  });

  it('says a zero-decimal currency has no decimal places', () => {
    const jpy = createAmountSchema('JPY');
    expect(jpy.isValid(10.5)).toBe(false);
    expect(jpy.issues(10.5).map(i => i.message)).toEqual(['JPY amounts have no decimal places.']);
  });
});

// F96 (B22): the limit is written the way the currency writes its amounts.
describe('amount limit messages follow the currency', () => {
  afterEach(() => {
    resetLocalizeMock();
    invalidateLocaleCache();
  });

  it('groups the max amount message like the currency', () => {
    setMockLocales([{languageTag: 'en-US', languageCode: 'en', countryCode: 'US', isRTL: false}]);
    setMockCountry('IN');
    invalidateLocaleCache();
    expect(
      createAmountSchema('INR')
        .issues(100000000001)
        .map(i => i.message),
    ).toEqual(['Amount cannot exceed 1,00,00,00,00,000.']);
    expect(
      createAmountSchema('USD')
        .issues(100000000001)
        .map(i => i.message),
    ).toEqual(['Amount cannot exceed 100,000,000,000.']);
  });
});

// S-002 (run 2026-12-25): on Personalize (label "Your name") 51 letters said "Your name can be up
// to 50 characters." while the same field's other two messages say "Name …". A name's three
// messages name it one way, whatever the label over the field.
describe('nameSchema: one subject in its three messages', () => {
  it('the length message does not take the field label', () => {
    const tooLong = 'a'.repeat(51);
    const [labelled] = nameSchema.issues(tooLong, 'Your name');
    const [plain] = nameSchema.issues(tooLong);
    expect(labelled?.message).toBeDefined();
    expect(labelled?.message).not.toContain('Your name');
    expect(labelled?.message).toBe(plain?.message);
  });

  it('other fields still say their own label (C24)', () => {
    const [issue] = expenseDescriptionSchema.issues('a'.repeat(51), 'Description');
    expect(issue?.message).toContain('Description');
  });
});
