/**
 * F24 (design audit 2026-12): "After this" on an edited move. The move being
 * edited is already in both balances, so it is taken out before the new one
 * is put in; otherwise the line counted it twice (and so was hidden on edit).
 */
import {balanceAfterMove} from '../../../../../src/features/accounts/hooks/useTransferForm';

// HDFC 5,000 and Fund 9,000 today, after a move of 2,000 from HDFC to Fund that is being edited.
const original = {fromKey: 'a:hdfc', toKey: 'a:fund', amount: 2000};
const hdfc = {key: 'a:hdfc', balance: 5000};
const fund = {key: 'a:fund', balance: 9000};
const cash = {key: 'a:cash', balance: 300};

it('a new move adds to the balances as they are', () => {
  expect(balanceAfterMove(hdfc, -1, 500, null)).toBe(4500);
  expect(balanceAfterMove(fund, 1, 500, null)).toBe(9500);
});

it('same ends, same amount: the balances stay as they are today', () => {
  expect(balanceAfterMove(hdfc, -1, 2000, original)).toBe(5000);
  expect(balanceAfterMove(fund, 1, 2000, original)).toBe(9000);
});

it('same ends, a changed amount: only the difference moves', () => {
  expect(balanceAfterMove(hdfc, -1, 2500, original)).toBe(4500);
  expect(balanceAfterMove(fund, 1, 2500, original)).toBe(9500);
});

it('a changed end: the old end gets the move back, the new end takes it', () => {
  // From is now Cash: HDFC is not in the new move, but Cash is.
  expect(balanceAfterMove(cash, -1, 2000, original)).toBe(-1700);
  expect(balanceAfterMove(fund, 1, 2000, original)).toBe(9000);
});

it('money units: no float drift', () => {
  expect(balanceAfterMove({key: 'a:x', balance: 0.3}, -1, 0.1, {fromKey: 'a:x', toKey: 'a:y', amount: 0.2})).toBe(0.4);
});
