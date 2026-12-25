/**
 * W7 fault 1 (iOS pass): "1,234" typed key by key in a two-decimal currency became "1.234" with
 * Add greyed and nothing said. Each key is one edit, so no paste rule saw it, and the form's own
 * decimals message waits for the field to be left. The field says why while it is typed: the
 * decimals the currency allows are passed, and the mark was keyed as the locale's thousands
 * separator (the group-mark message) or as a decimal point (the decimals message).
 */
import {amountEditProblem, excessDecimalsProblem, markAsTyped} from '../../../src/domain/amountInput';

describe('excessDecimalsProblem', () => {
  it('a comma keyed where the comma groups digits, then more digits than the currency has: group mark', () => {
    expect(excessDecimalsProblem('1.234', 2, ',', ',')).toBe('groupMark');
  });

  it('a point keyed, then more digits than the currency has: the decimals message', () => {
    expect(excessDecimalsProblem('1.234', 2, '.', ',')).toBe('decimals');
  });

  it('a comma keyed where the comma is the decimal mark (de): the decimals message', () => {
    expect(excessDecimalsProblem('1.234', 2, ',', '.')).toBe('decimals');
  });

  it('a text set by the form, with no mark keyed: the decimals message', () => {
    expect(excessDecimalsProblem('12.505', 2, null, ',')).toBe('decimals');
  });

  it.each([
    ['1.234', 3],
    ['1.23', 2],
    ['1.', 2],
    ['1234', 2],
    ['', 2],
    ['1234', 0],
  ])('%s in a %i-decimal currency is an amount: nothing to say', (text, decimals) => {
    expect(excessDecimalsProblem(text, decimals, ',', ',')).toBeNull();
  });

  it('a dinar amount typed with a comma is kept as an amount (E-02, owner decision 14)', () => {
    expect(excessDecimalsProblem('1.234', 3, ',', ',')).toBeNull();
  });

  it('any decimal in a no-decimal currency is said', () => {
    expect(excessDecimalsProblem('12.5', 0, '.', ',')).toBe('decimals');
  });

  it('a sum: any figure past the decimals is said', () => {
    expect(excessDecimalsProblem('5+1.234', 2, ',', ',')).toBe('groupMark');
    expect(excessDecimalsProblem('1.234+5', 2, ',', ',')).toBe('groupMark');
    expect(excessDecimalsProblem('1.23+5', 2, ',', ',')).toBeNull();
  });

  it('a signed balance', () => {
    expect(excessDecimalsProblem('-1.234', 2, ',', ',')).toBe('groupMark');
  });
});

describe('markAsTyped', () => {
  it('a keyed comma is remembered across the digits typed after it', () => {
    let mark = markAsTyped('1,', null);
    expect(mark).toBe(',');
    for (const edit of ['1.2', '1.23', '1.234']) {
      mark = markAsTyped(edit, mark);
    }
    expect(mark).toBe(',');
  });

  it('a keyed point is a point', () => {
    expect(markAsTyped('1.', null)).toBe('.');
  });

  it('the Arabic decimal mark is a point', () => {
    expect(markAsTyped('1٫', null)).toBe('.');
  });

  it('deleting the mark forgets it', () => {
    expect(markAsTyped('1', ',')).toBeNull();
  });
});

describe('amountEditProblem after keys faster than the field redraws (E-02, W8 Android)', () => {
  // Changed on purpose (final review M1): read against the shown "1.23" this is a paste over it.
  // The burst is read against the native text the key before left (AmountInput, lastKeyed).
  it('reads "1,234" over a shown "1.23" as a paste', () => {
    expect(amountEditProblem('1,234', '1.23')).toBe('groupMark');
  });

  it('reads "1,234" on the native "1,23" the key before left as one key', () => {
    expect(amountEditProblem('1,234', '1,23')).toBeNull();
  });

  it('still refuses "1,234" pasted into an empty field', () => {
    expect(amountEditProblem('1,234', '')).toBe('groupMark');
  });
});
