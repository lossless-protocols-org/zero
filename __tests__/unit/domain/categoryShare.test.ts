/** The one share rule of Reports and its PDFs (audit 2026-11-29 M10), worked by hand. */
import {categoryShare, shareBase} from '../../../src/domain/categoryShare';

it('the whole is the positive slices only', () => {
  // Food 1,000 and Clothes −200: the whole is 1,000, not the net 800.
  expect(shareBase([1000, -200])).toBe(1000);
  expect(shareBase([])).toBe(0);
});

it('a slice of the whole is its rounded percent, and never more than 100', () => {
  expect(categoryShare(1000, shareBase([1000, -200]))).toEqual({kind: 'percent', percent: 100});
  expect(categoryShare(3000.3, 5560.3)).toEqual({kind: 'percent', percent: 54});
  expect(categoryShare(1, 100)).toEqual({kind: 'percent', percent: 1});
});

it('under one percent is "under one"; a slice at or below zero, or no whole, has none', () => {
  expect(categoryShare(4, 1004)).toEqual({kind: 'underOne'});
  expect(categoryShare(0.99, 100)).toEqual({kind: 'underOne'});
  expect(categoryShare(-200, 1000)).toEqual({kind: 'none'});
  expect(categoryShare(0, 1000)).toEqual({kind: 'none'});
  expect(categoryShare(5, 0)).toEqual({kind: 'none'});
});
