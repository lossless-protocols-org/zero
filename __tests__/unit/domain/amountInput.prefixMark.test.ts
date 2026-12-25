/**
 * Final review, finding 1 (E-01, E-02): a pasted "Rs.500", the way bank and UPI messages
 * write amounts, kept the abbreviation's full stop as a decimal point and saved 0.50. A paste
 * whose "," or "." touches a letter or sign belongs to that word, not to the figure, so no
 * reading of it is safe: it is refused with its own message.
 */
import {amountEditProblem} from '../../../src/domain/amountInput';

const PREFIXED = ['Rs.500', 'Rs.1500', 'INR.250', 'Rs. 500', 'Rs .500', 'rs.75.50', 'Rs.1,500'];

it.each(PREFIXED)('a pasted %s is refused (plain field)', pasted => {
  expect(amountEditProblem(pasted, '')).not.toBeNull();
  expect(amountEditProblem(pasted, '')).not.toBe('unreadable');
});

it.each(PREFIXED)('a pasted %s is refused (field that takes sums)', pasted => {
  expect(amountEditProblem(pasted, '', {operators: true})).not.toBeNull();
  expect(amountEditProblem(pasted, '', {operators: true})).not.toBe('unreadable');
});

it('names the problem as a mark that belongs to a word', () => {
  expect(amountEditProblem('Rs.500', '')).toBe('markInWord');
});

it('a sign or word with no mark beside it keeps the figure readable', () => {
  expect(amountEditProblem('₹1234', '')).toBe('unreadable');
  expect(amountEditProblem('1234 INR', '')).toBe('unreadable');
  expect(amountEditProblem('$12.50', '')).toBe('unreadable');
  expect(amountEditProblem('Rs 500', '')).toBe('unreadable');
});

it('plain figures and a minus sign stay as they were', () => {
  expect(amountEditProblem('.5', '')).toBeNull();
  expect(amountEditProblem('0.50', '')).toBeNull();
  expect(amountEditProblem('-.5', '', {allowNegative: true})).toBeNull();
  expect(amountEditProblem('12.5-3', '', {operators: true})).toBeNull();
});

it('typing key by key is not judged as a paste', () => {
  expect(amountEditProblem('5.', '5')).toBeNull();
  expect(amountEditProblem('R', '')).toBe('unreadable');
});
