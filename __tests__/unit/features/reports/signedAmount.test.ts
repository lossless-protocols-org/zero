/** A change is shown with its direction: "+₹289", "−₹300", and nothing before a zero. */
import {signedAmount} from '../../../../src/features/reports/signedAmount';

const format = (amount: number): string => `₹${amount}`;

it('puts a plus before a rise, a minus sign before a fall, and nothing before zero', () => {
  expect(signedAmount(format, 289)).toBe('+₹289');
  expect(signedAmount(format, -300)).toBe('−₹300');
  expect(signedAmount(format, 0)).toBe('₹0');
});
