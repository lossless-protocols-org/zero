/**
 * Launch items E-01 and E-02. E-01: a digit from any keypad (Arabic-Indic, Persian, Devanagari,
 * full-width…) and the Arabic decimal mark read as the number a Latin keypad would give.
 * E-02 (owner decision 14): a pasted amount that holds a thousands separator is refused, with
 * its own reason, so "1,234" is never saved as 1.234 in a three-decimal currency.
 */
import {amountEditProblem, normalizeAmountInput, normalizeSignedAmountInput} from '../../../src/domain/amountInput';

describe('E-01: digits that are not Latin', () => {
  it.each([
    ['١٢٣', '123'], // Arabic-Indic
    ['١٢٫٥', '12.5'], // with the Arabic decimal mark
    ['۱۲', '12'], // Persian
    ['۱۲٫۵', '12.5'],
    ['१२३', '123'], // Devanagari (starts at U+0966: the low nibble is not the digit)
    ['৪৫', '45'], // Bengali
    ['１２.５', '12.5'], // full-width
    ['𝟗𝟎', '90'], // outside the basic plane
    ['1٢3', '123'], // mixed
    ['١٢،٥', '12.5'], // the Arabic comma (U+060C), a key beside the digits on iOS: was 125
    ['12،5', '12.5'],
    ['１２，５', '12.5'], // the full-width comma, full stop and ideographic full stop
    ['１２．５', '12.5'],
    ['12。5', '12.5'],
  ])('%s reads as %s', (typed, expected) => {
    expect(normalizeAmountInput(typed)).toBe(expected);
  });

  it('a signed field reads them too', () => {
    expect(normalizeSignedAmountInput('-١٢٫٥')).toBe('-12.5');
    expect(normalizeSignedAmountInput('−۱۲')).toBe('-12');
  });

  it.each(['٫', '،', '，', '．', '。'])('typed one key at a time with %s, none of them is a problem', mark => {
    let shown = '';
    for (const key of ['١', '٢', mark, '٥']) {
      expect(amountEditProblem(shown + key, shown)).toBeNull();
      shown = normalizeAmountInput(shown + key);
    }
    expect(shown).toBe('12.5');
  });

  it('a character the field cannot read is named, not dropped in silence', () => {
    expect(amountEditProblem('12a', '12')).toBe('unreadable');
    expect(amountEditProblem('$12.50', '')).toBe('unreadable');
    expect(amountEditProblem('12+', '12')).toBe('unreadable');
    expect(amountEditProblem('12+', '12', {operators: true})).toBeNull();
    expect(amountEditProblem('-12', '', {allowNegative: true})).toBeNull();
    expect(amountEditProblem('-12', '')).toBe('unreadable');
  });
});

describe('E-02: a pasted amount with a thousands separator is refused', () => {
  it.each([
    '1,234.50', // two kinds of mark
    '1.234,50',
    '1,234', // a mark then exactly three digits
    '1.234',
    '12,34,567.50', // Indian grouping
    '1,234,567',
    '1 234,50', // French and Swedish write a space
    '1 234,50',
    '1 234',
    "1'234.50", // Swiss
    '1’234',
    '١٬٢٣٤٫٥', // the Arabic thousands separator
    '۱٬۲۳۴',
    '١،٢٣٤', // a comma then exactly three digits, in any script's comma
    '1，234',
  ])('%s', pasted => {
    expect(amountEditProblem(pasted, '')).toBe('groupMark');
  });

  it.each([
    ['12,5', '12.5'],
    ['12.50', '12.50'],
    ['0.125', '0.125'], // a dinar amount: nothing is grouped after a lone zero
    ['0,125', '0.125'],
    ['1234.567', '1234.567'],
    ['1234', '1234'],
    ['12,34', '12.34'],
  ])('%s is read, as %s', (pasted, expected) => {
    expect(amountEditProblem(pasted, '')).toBeNull();
    expect(normalizeAmountInput(pasted)).toBe(expected);
  });

  it('a three-decimal amount TYPED key by key is never refused (dinar: 1.234 is an amount)', () => {
    let shown = '';
    for (const key of ['1', '.', '2', '3', '4']) {
      expect(amountEditProblem(shown + key, shown)).toBeNull();
      shown = normalizeAmountInput(shown + key);
    }
    expect(shown).toBe('1.234');
    // A comma keypad, the same amount.
    expect(amountEditProblem('1,234', '1,23')).toBeNull();
  });

  it('the Arabic thousands separator is named even when typed alone', () => {
    expect(amountEditProblem('1٬', '1')).toBe('groupMark');
  });

  it('in a sum, each pasted number is read on its own', () => {
    expect(amountEditProblem('1,234+5', '', {operators: true})).toBe('groupMark');
    expect(amountEditProblem('12,5+1,5', '', {operators: true})).toBeNull();
  });
});
