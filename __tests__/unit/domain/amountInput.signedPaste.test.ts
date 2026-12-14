/**
 * Review of Wave 2, findings 1 and 5 (E-02): a pasted grouped figure with a currency sign or
 * another character attached is refused for its group mark, never read with the comma as a
 * decimal (a thousand times off). So is "1,234" pasted over a field that already held "1234".
 */
import {amountEditProblem} from '../../../src/domain/amountInput';

const ATTACHED = ['₹1,234', '$1,234', '€1.234', 'USD1,234', '1,234₹', '(1,234)', '=1,234', '₹12,345'];

it.each(ATTACHED)('a pasted %s is refused for its group mark (plain field)', pasted => {
  expect(amountEditProblem(pasted, '')).toBe('groupMark');
});

it.each(ATTACHED)('a pasted %s is refused for its group mark (field that takes sums)', pasted => {
  expect(amountEditProblem(pasted, '', {operators: true})).toBe('groupMark');
});

it.each(['1,234/-', '+1,234'])('a pasted %s is refused in a plain field', pasted => {
  expect(amountEditProblem(pasted, '')).toBe('groupMark');
});

it('a sign on a figure that is not grouped is still only unreadable', () => {
  expect(amountEditProblem('$12.50', '')).toBe('unreadable');
  expect(amountEditProblem('₹1234', '')).toBe('unreadable');
  expect(amountEditProblem('₹9,99', '')).toBe('unreadable');
});

describe('finding 5: a mark put into digits already there', () => {
  it('"1,234" over "1234" is refused, comma or point', () => {
    expect(amountEditProblem('1,234', '1234')).toBe('groupMark');
    expect(amountEditProblem('1.234', '1234')).toBe('groupMark');
    expect(amountEditProblem('1,234', '12234')).toBe('groupMark');
  });

  it('typing on is not: the last digit of 1.234, a mark at the end, a digit deleted', () => {
    expect(amountEditProblem('1.234', '1.23')).toBeNull();
    expect(amountEditProblem('100.', '100')).toBeNull();
    expect(amountEditProblem('12.50', '1250')).toBeNull();
    expect(amountEditProblem('1,234', '1,2345')).toBeNull();
  });
});
