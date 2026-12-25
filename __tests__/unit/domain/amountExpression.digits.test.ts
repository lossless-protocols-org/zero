/** Launch item E-01: the calculator field reads non-Latin digits and the Arabic decimal mark like Latin ones. */
import {evaluateAmountExpression, normalizeAmountExpression} from '../../../src/domain/amountExpression';

it.each([
  ['١٢٣', '123'],
  ['١٢٫٥', '12.5'],
  ['١٢،٥+١', '12.5+1'],
  ['۱۲', '12'],
  ['١٢+۳', '12+3'],
  ['१०×२', '10×2'],
])('%s reads as %s', (typed, expected) => {
  expect(normalizeAmountExpression(typed)).toBe(expected);
});

it('a sum typed in Arabic-Indic digits has the Latin result', () => {
  expect(evaluateAmountExpression('١٢٫٥+٢٫٥', 2)).toEqual({kind: 'value', value: 15, isSum: true});
});

it('a three-decimal currency keeps its third decimal', () => {
  expect(evaluateAmountExpression('١٫٢٣٤', 3)).toEqual({kind: 'value', value: 1.234, isSum: false});
});
