/**
 * B118 (TRD-105): the biggest category's share is of the positive slices, by
 * the one rule Reports and the PDFs use (domain/categoryShare). A category of
 * net refunds lowers the month's Spent but not the whole a share is of, so the
 * tile never passes 100%.
 */
import {periodFor} from '../../../src/domain/period';
import {insightsOf, type TrendPoint} from '../../../src/domain/trends';
import {categoryShare, shareBase} from '../../../src/domain/categoryShare';

const month = (byCategory: Record<string, number>): TrendPoint => {
  const spent = Object.values(byCategory).reduce((total, amount) => total + amount, 0);
  return {
    key: '2026-11',
    period: periodFor('2026-11'),
    spent,
    refunded: 0,
    received: 0,
    kept: -spent,
    count: 2,
    byCategory,
  };
};
const biggest = (point: TrendPoint) => insightsOf(point, []).find(insight => insight.kind === 'biggestCategory');

it('TRD-105 Food 500 with Shopping 100 back is 100% of spending, as Reports says, never 125%', () => {
  const point = month({food: 500, shopping: -100});
  expect(biggest(point)).toEqual({kind: 'biggestCategory', categoryId: 'food', percent: 100, spent: 500});
  // The same figure the Reports row and the PDF table show.
  expect(categoryShare(500, shareBase(Object.values(point.byCategory)))).toEqual({kind: 'percent', percent: 100});
});

it('a refund category beside two spent ones leaves their shares of the positive whole', () => {
  expect(biggest(month({food: 600, fuel: 400, shopping: -200}))).toMatchObject({categoryId: 'food', percent: 60});
});

it('with no refunds the share is of the month as before', () => {
  expect(biggest(month({food: 700, fuel: 300, rent: 250}))).toMatchObject({categoryId: 'food', percent: 56});
});
