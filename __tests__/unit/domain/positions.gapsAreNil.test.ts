/**
 * H11, P5-H2, P5-R1 (design audit 2026-12, ruling D-D): the Value change and
 * Check gap line is shown only when one of its figures is not zero. One
 * helper answers "is there nothing to say", for Home and Reports alike.
 * Gross counts: +300 and −300 net to 0 but are two real gaps.
 */
import {gapsAreNil} from '../../../src/domain/positions';

const nil = {revaluations: 0, adjustments: 0, grossAdjustments: 0};

it('all three at zero: nothing to say', () => {
  expect(gapsAreNil(nil)).toBe(true);
});

it('−0 is zero', () => {
  expect(gapsAreNil({revaluations: -0, adjustments: -0, grossAdjustments: -0})).toBe(true);
});

it('a value change alone is something', () => {
  expect(gapsAreNil({...nil, revaluations: 289})).toBe(false);
  expect(gapsAreNil({...nil, revaluations: -150})).toBe(false);
});

it('a check gap alone is something', () => {
  expect(gapsAreNil({...nil, adjustments: -300, grossAdjustments: 300})).toBe(false);
});

it('gaps that cancel out (+300, −300) net to 0 and are still something', () => {
  expect(gapsAreNil({...nil, grossAdjustments: 600})).toBe(false);
});
