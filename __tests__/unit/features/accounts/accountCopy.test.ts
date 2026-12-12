/** How the account screens read what is typed and show a direction. */
import {CHECK_LABEL, moveRuleKey, parseSignedAmount} from '../../../../src/features/accounts/accountCopy';

it('reads a signed amount as people type it, and nothing else', () => {
  expect(parseSignedAmount('-1200.50')).toBe(-1200.5);
  // W5: a comma is the decimal mark, never grouping ('1200,50' used to become 120050).
  expect(parseSignedAmount('1200,50')).toBe(1200.5);
  expect(parseSignedAmount('-0,5')).toBe(-0.5);
  expect(parseSignedAmount('1,200.50')).toBeNaN();
  expect(parseSignedAmount(' 1200 ')).toBe(1200);
  expect(parseSignedAmount('−300')).toBe(-300);
  expect(parseSignedAmount('12abc')).toBeNaN();
  expect(parseSignedAmount('')).toBeNaN();
  expect(parseSignedAmount('1.2.3')).toBeNaN();
});

it('names checking a balance by what the account is', () => {
  expect(CHECK_LABEL.card).toBe(CHECK_LABEL.loan);
  expect(CHECK_LABEL.spend).not.toBe(CHECK_LABEL.save);
});

/**
 * F26 (owner §5 #18), P5-F4: the Move form's rule line is chosen by the kinds
 * of its two ends. A loan repayment used to get the lending words, and two
 * own accounts got a sentence the after line now says ("totals unchanged").
 */
describe('moveRuleKey: the rule line by the two ends', () => {
  const bank = {kind: 'account', side: 'held', loan: false} as const;
  const savings = {kind: 'account', side: 'held', loan: false} as const;
  const card = {kind: 'account', side: 'owed', loan: false} as const;
  const loan = {kind: 'account', side: 'owed', loan: true} as const;
  const person = {kind: 'person', side: 'held', loan: false} as const;

  it('two own accounts: no rule line (the after line says the totals do not change)', () => {
    expect(moveRuleKey(bank, savings)).toBeNull();
  });
  it('paying a card: interest or a fee is separate', () => {
    expect(moveRuleKey(bank, card)).toBe('accounts.moveFootCard');
  });
  it('paying a loan: repayment words, not lending words', () => {
    expect(moveRuleKey(bank, loan)).toBe('accounts.moveLineLoan');
    expect(moveRuleKey(loan, bank)).toBe('accounts.moveLineLoan');
  });
  it('a person at either end: lending or borrowing', () => {
    expect(moveRuleKey(bank, person)).toBe('accounts.moveLinePerson');
    expect(moveRuleKey(person, bank)).toBe('accounts.moveLinePerson');
    expect(moveRuleKey(person, loan)).toBe('accounts.moveLinePerson');
  });
  it('an end not picked yet: no rule line', () => {
    expect(moveRuleKey(undefined, card)).toBeNull();
    expect(moveRuleKey(bank, undefined)).toBeNull();
  });
});
