/**
 * What stood out, as tiles (Trends redesign): the insights' facts in another
 * order, shares first, plus the kept share against its usual; at most six,
 * and none that the numbers do not carry.
 */
import {periodFor} from '../../../src/domain/period';
import {insightsOf, type TrendPoint} from '../../../src/domain/trends';
import {trendTiles} from '../../../src/domain/trendTiles';

const point = (key: string, spent: number, more: Partial<TrendPoint> = {}): TrendPoint => {
  const received = more.received ?? 0;
  return {
    key,
    period: periodFor(key),
    spent,
    refunded: 0,
    received,
    kept: received - spent,
    count: spent > 0 ? 3 : 0,
    byCategory: {},
    ...more,
  };
};
const tilesOf = (month: TrendPoint, history: readonly TrendPoint[]) =>
  trendTiles(month, history, insightsOf(month, history));

const history = [
  point('2026-05', 1000, {received: 1250, byCategory: {food: 500, fuel: 300, rent: 200}}),
  point('2026-06', 1000, {received: 1250, byCategory: {food: 500, fuel: 300, rent: 200}}),
  point('2026-07', 1000, {received: 1250, byCategory: {food: 500, fuel: 300, rent: 200}}),
];

it('shares come first: kept against its usual, the biggest category; then spending against usual', () => {
  const month = point('2026-08', 1250, {received: 2000, byCategory: {food: 700, fuel: 150, rent: 400}});
  const tiles = tilesOf(month, history);
  // T5 (design audit 2026-12): the kept change leads with the share itself ("38% kept, usually
  // 20%"), so the plain kept tile would repeat its figure: the change takes its place.
  expect(tiles.map(tile => tile.kind)).toEqual([
    'keptShareChange',
    'biggestCategory',
    'spendingAgainstUsual',
    'highestSpending',
    'categoryAgainstUsual',
    'categoryAgainstUsual',
  ]);
  // 750 of 2000 kept is 38%; the months before kept 250 of 1250, 20%.
  expect(tiles[0]).toEqual({kind: 'keptShareChange', value: 18, direction: 'up', share: 38, usual: 20});
  expect(tiles[1]).toMatchObject({kind: 'biggestCategory', value: 56, categoryId: 'food'});
  expect(tiles[2]).toMatchObject({kind: 'spendingAgainstUsual', value: 25, direction: 'up'});
  expect(tiles[3]).toMatchObject({kind: 'highestSpending', value: 4});
  expect(tiles[4]).toMatchObject({kind: 'categoryAgainstUsual', value: 40, direction: 'up', categoryId: 'food'});
  // With the kept tile gone, the category that fell (fuel) is the sixth fact.
  expect(tiles[5]).toMatchObject({kind: 'categoryAgainstUsual', value: 50, direction: 'down', categoryId: 'fuel'});
  expect(tiles).toHaveLength(6);
});

it('every tile but the kept change carries the insight it shows, for its sentence', () => {
  const month = point('2026-08', 1250, {received: 2000, byCategory: {food: 700, fuel: 150, rent: 400}});
  const insights = insightsOf(month, history);
  const tiles = trendTiles(month, history, insights);
  for (const tile of tiles) {
    if (tile.kind !== 'keptShareChange') {
      expect(insights).toContain(tile.insight);
    }
  }
});

it('B181 a month that spent more than came in leads with the excess; no tile says a negative share was kept', () => {
  const month = point('2026-08', 800, {received: 500, byCategory: {food: 500, fuel: 300}});
  const tiles = tilesOf(month, history);
  // TRD-104: the excess is the one tile about money in; "-60% kept, usually 20%" said it a second time, wrongly.
  expect(tiles.map(tile => tile.kind)).toEqual([
    'spentMoreThanReceived',
    'biggestCategory',
    'spendingAgainstUsual',
    'lowestSpending',
    'categoryAgainstUsual',
  ]);
  expect(tiles[0]).toMatchObject({value: 300});
  expect(tiles[2]).toMatchObject({value: 20, direction: 'down'});
  expect(tiles[4]).toMatchObject({direction: 'down', categoryId: 'rent', value: 100});
});

it('B181 a month that kept nothing (spent all that came in) is still set against the usual', () => {
  const month = point('2026-08', 500, {received: 500, byCategory: {food: 500}});
  expect(tilesOf(month, history)).toContainEqual({
    kind: 'keptShareChange',
    value: 20,
    direction: 'down',
    share: 0,
    usual: 20,
  });
});

it('B181 a usual below zero (earlier months that overspent) is not said as "usually -30%"', () => {
  const overspent = [point('2026-06', 1300, {received: 1000}), point('2026-07', 1300, {received: 1000})];
  const kinds = tilesOf(point('2026-08', 500, {received: 1000}), overspent).map(tile => tile.kind);
  expect(kinds).toContain('keptShare');
  expect(kinds).not.toContain('keptShareChange');
});

it('no kept change without money in, with fewer than two earlier months of money in, or when it is the same', () => {
  const kept = (month: TrendPoint, before: readonly TrendPoint[]) =>
    tilesOf(month, before)
      .map(tile => tile.kind)
      .filter(kind => kind === 'keptShare' || kind === 'keptShareChange' || kind === 'spentMoreThanReceived');
  // No money in this month: no share at all.
  expect(kept(point('2026-08', 1000, {byCategory: {food: 1000}}), history)).toEqual([]);
  // One earlier month with money in is no "usual".
  const thin = [point('2026-06', 1000), point('2026-07', 1000, {received: 1250})];
  expect(kept(point('2026-08', 1000, {received: 2000}), thin)).toEqual(['keptShare']);
  // The same share as usual (20%) is not news.
  expect(kept(point('2026-08', 1000, {received: 1250}), history)).toEqual(['keptShare']);
  // T5: a share that moved is told once, by the change, never as two tiles with one figure.
  expect(kept(point('2026-08', 1000, {received: 2000}), history)).toEqual(['keptShareChange']);
});

it('a month with nothing to say has no tiles', () => {
  // The same month again, with no money in: only its biggest category is a fact.
  const same = point('2026-08', 1000, {byCategory: {food: 500, fuel: 300, rent: 200}});
  expect(tilesOf(same, history).map(tile => tile.kind)).toEqual(['biggestCategory']);
  expect(tilesOf(point('2026-08', 0), [])).toEqual([]);
});
