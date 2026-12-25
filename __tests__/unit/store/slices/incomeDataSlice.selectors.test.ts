/**
 * Owner ruling A6 (fix run F1; F74 B6 brings money in onto Home's swipe
 * delete): money in waiting on the undo strip is out of the month's Money in
 * at once, so the figure agrees with the list. Memoised on the undo host's
 * own set.
 */
import type {IncomeData} from '../../../../src/domain/types';
import {store} from '../../../../src/store/store';
import {fetchIncomesByMonth, selectReceived} from '../../../../src/store/slices/incomeDataSlice';

const income = (id: string, amount: number): IncomeData =>
  ({
    id,
    userId: 'u',
    categoryId: 'c',
    accountId: 'a',
    amount,
    date: '2026-10-03',
    note: '',
    createdAt: 0,
    updatedAt: 0,
  }) as IncomeData; // the IsoDay brand: the literal is a valid day

it('leaves out money in waiting on the undo strip, and stays memoised on the same set', () => {
  store.dispatch(fetchIncomesByMonth.pending('ri', '2026-10'));
  store.dispatch(fetchIncomesByMonth.fulfilled([income('pay', 50000), income('gift', 2000)], 'ri', '2026-10'));
  expect(selectReceived(store.getState(), '2026-10')).toBe(52000);
  const pending: ReadonlySet<string> = new Set(['gift']);
  expect(selectReceived(store.getState(), '2026-10', pending)).toBe(50000);
  const first = selectReceived(store.getState(), '2026-10', pending);
  expect(selectReceived(store.getState(), '2026-10', pending)).toBe(first);
});
