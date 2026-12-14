import {majorOf, PRO_MAJOR, usedZeroBeforePro} from '../../../src/pro/appVersion';

it('reads the major number of a version, or nothing', () => {
  expect(majorOf('2.8.0')).toBe(2);
  expect(majorOf('3.0.0')).toBe(3);
  expect(majorOf('10.1')).toBe(10);
  for (const unreadable of [null, '', 'three', 'v3.0', '3', '.5']) {
    expect(majorOf(unreadable)).toBeNull();
  }
});

it('zero Pro arrived in 3', () => {
  expect(PRO_MAJOR).toBe(3);
});

// Pricing round 3, ruling 4: people who used zero before 3.0 also read a thank-you line.
it('an install first seen below 3 used zero before Pro; 3.x and unknown did not', () => {
  expect(usedZeroBeforePro('2.8.0')).toBe(true);
  expect(usedZeroBeforePro('2.7.1')).toBe(true);
  expect(usedZeroBeforePro('1.0.0')).toBe(true);
  expect(usedZeroBeforePro('3.0.0')).toBe(false);
  expect(usedZeroBeforePro('3.1.2')).toBe(false);
  expect(usedZeroBeforePro(null)).toBe(false);
  expect(usedZeroBeforePro('unreadable')).toBe(false);
});
