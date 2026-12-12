import {
  isOneEditFrom,
  normalizeAmountInput,
  normalizeSignedAmountInput,
  withoutGrouping,
} from '../../../src/domain/amountInput';

describe('normalizeAmountInput', () => {
  it('treats a comma from a European numeric keyboard as the decimal point', () => {
    // BudgetSheet used to strip the comma and store 1250 instead of 12.50.
    expect(normalizeAmountInput('12,50')).toBe('12.50');
    expect(Number(normalizeAmountInput('12,50'))).toBe(12.5);
  });

  it('leaves dot-decimal input untouched', () => {
    expect(normalizeAmountInput('12.50')).toBe('12.50');
    expect(normalizeAmountInput('1234')).toBe('1234');
  });

  it('keeps only the first separator instead of rejecting the edit', () => {
    expect(normalizeAmountInput('12.5.0')).toBe('12.50');
    expect(normalizeAmountInput('12,5,0')).toBe('12.50');
    expect(normalizeAmountInput('1..5')).toBe('1.5');
  });

  it('drops anything that is not a digit or a separator', () => {
    expect(normalizeAmountInput('₹1234')).toBe('1234');
    expect(normalizeAmountInput('12 34')).toBe('1234');
    expect(normalizeAmountInput('-40')).toBe('40');
    expect(normalizeAmountInput('abc')).toBe('');
  });

  it('supports partial input while typing', () => {
    expect(normalizeAmountInput('')).toBe('');
    expect(normalizeAmountInput('12,')).toBe('12.');
    expect(normalizeAmountInput('.')).toBe('.');
  });

  it('never produces a string Number() cannot parse', () => {
    const samples = ['12,50', '1.2.3', '₹9,99', '0,01', '1000000', '12,', ''];
    for (const sample of samples) {
      const normalized = normalizeAmountInput(sample);
      if (normalized === '' || normalized === '.') {
        continue;
      }
      expect(Number.isNaN(Number(normalized))).toBe(false);
    }
  });
});

// F88 (ruling A8) and F82 (ruling C23): a separator or an extra decimal is kept as typed, never
// dropped, so the amount on screen is the amount the form validates; the amount rules then say why
// it cannot be saved ("JPY amounts have no decimal places.") and the button stays off.
describe('normalizeAmountInput — currency decimals', () => {
  it('never turns 10.5 into 105 in a zero-decimal currency', () => {
    expect(normalizeAmountInput('10.5', 0)).toBe('10.5');
    expect(Number(normalizeAmountInput('10,5', 0))).toBe(10.5);
    expect(normalizeAmountInput('1.5', 0)).toBe('1.5');
    expect(normalizeAmountInput('12,', 0)).toBe('12.');
  });

  it('keeps a third decimal so the decimals rule can explain it', () => {
    expect(normalizeAmountInput('12.345', 2)).toBe('12.345');
    expect(normalizeAmountInput('12.3456', 3)).toBe('12.3456');
    expect(normalizeAmountInput('12.3', 2)).toBe('12.3');
  });

  it('leaves input alone when no precision is given', () => {
    expect(normalizeAmountInput('12.3456')).toBe('12.3456');
  });
});

describe('normalizeSignedAmountInput', () => {
  it('keeps one leading minus and reads a comma as the decimal mark', () => {
    expect(normalizeSignedAmountInput('-1200,50')).toBe('-1200.50');
    expect(normalizeSignedAmountInput('−300')).toBe('-300');
    expect(normalizeSignedAmountInput('12-3')).toBe('123');
    expect(normalizeSignedAmountInput('1400,505', 2)).toBe('1400.505');
    expect(normalizeSignedAmountInput('-1500,5', 0)).toBe('-1500.5');
  });
});

// X11 (design audit 2026-12): AmountInput takes `allowNegative` for a balance that may be below zero.
describe('normalizeAmountInput — allowNegative', () => {
  it('keeps one leading minus, typed as "-" or "−"', () => {
    expect(normalizeAmountInput('-40', undefined, {allowNegative: true})).toBe('-40');
    expect(normalizeAmountInput('−300', 2, {allowNegative: true})).toBe('-300');
    expect(normalizeAmountInput('--5', 2, {allowNegative: true})).toBe('-5');
    expect(normalizeAmountInput('-', 2, {allowNegative: true})).toBe('-');
  });

  it('drops a minus that is not leading', () => {
    expect(normalizeAmountInput('12-3', 2, {allowNegative: true})).toBe('123');
  });

  it('refuses the minus without the option', () => {
    expect(normalizeAmountInput('-40', 2)).toBe('40');
    expect(normalizeAmountInput('-40', 2, {allowNegative: false})).toBe('40');
  });

  it('still reads a comma as the decimal point', () => {
    expect(normalizeAmountInput('-1200,50', 2, {allowNegative: true})).toBe('-1200.50');
    expect(normalizeAmountInput('20,000', 2, {allowNegative: true})).toBe('20.000'); // C23: a third decimal is kept
  });
});

// X11 follow-up: text edited from the grouped display loses its grouping before it is read.
describe('withoutGrouping', () => {
  it('drops the grouping separator, whichever the locale uses', () => {
    expect(withoutGrouping('20,0005', ',')).toBe('200005');
    expect(withoutGrouping('1,50,339.5', ',')).toBe('150339.5');
    expect(withoutGrouping('20.000,5', '.')).toBe('20000,5');
    expect(withoutGrouping('20 000', ' ')).toBe('20 000');
    expect(withoutGrouping('20 000', ' ')).toBe('20000');
  });

  it('leaves the text alone without a separator', () => {
    expect(withoutGrouping('12,5', '')).toBe('12,5');
  });
});

describe('isOneEditFrom', () => {
  it('is true for the same text or one character typed, deleted or replaced', () => {
    expect(isOneEditFrom('20,000', '20,000')).toBe(true);
    expect(isOneEditFrom('20,0005', '20,000')).toBe(true);
    expect(isOneEditFrom('520,000', '20,000')).toBe(true);
    expect(isOneEditFrom('20,00', '20,000')).toBe(true);
    expect(isOneEditFrom('29,000', '20,000')).toBe(true);
  });

  it('is false for text typed afresh', () => {
    expect(isOneEditFrom('20000,', '20,000')).toBe(false);
    expect(isOneEditFrom('20,5', '20,000')).toBe(false);
    expect(isOneEditFrom('7', '20,000')).toBe(false);
  });
});
