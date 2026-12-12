/**
 * Owner walk 2026-12-12 (Reports ask 4): the "Stood out" tiles drew their
 * direction as ▲ / ▼ text glyphs, which the mono font rendered poorly. Each
 * tile now leads with a lucide icon that says what it is about (TrendTiles
 * draws it in the tile's own tone).
 */
import {tileIcon} from '../../../../src/features/reports/trendTileIcon';
import type {TrendTile} from '../../../../src/domain/trendTiles';

/** Only `kind`, `direction` and `categoryId` decide the icon: the rest of a tile is not read. */
const tile = (shape: Record<string, unknown>): TrendTile => shape as unknown as TrendTile; // a partial fixture, see above
const noIcon = (): string => '';

it('says what each tile is about', () => {
  expect(tileIcon(tile({kind: 'keptShare'}), noIcon)).toBe('piggy-bank');
  expect(tileIcon(tile({kind: 'keptShareChange', direction: 'down'}), noIcon)).toBe('piggy-bank');
  expect(tileIcon(tile({kind: 'spentMoreThanReceived'}), noIcon)).toBe('alert-triangle');
  expect(tileIcon(tile({kind: 'spendingAgainstUsual', direction: 'up'}), noIcon)).toBe('trending-up');
  expect(tileIcon(tile({kind: 'spendingAgainstUsual', direction: 'down'}), noIcon)).toBe('trending-down');
  expect(tileIcon(tile({kind: 'lowestSpending'}), noIcon)).toBe('trending-down');
  expect(tileIcon(tile({kind: 'highestSpending'}), noIcon)).toBe('trending-up');
  expect(tileIcon(tile({kind: 'categoryAgainstUsual', direction: 'up'}), noIcon)).toBe('trending-up');
});

it("the biggest category shows the category's own icon, or a share badge when it has none", () => {
  const icons: Record<string, string> = {food: 'utensils-crossed', odd: 'not-an-icon'};
  const iconOf = (id: string): string => icons[id] ?? '';
  expect(tileIcon(tile({kind: 'biggestCategory', categoryId: 'food'}), iconOf)).toBe('utensils-crossed');
  expect(tileIcon(tile({kind: 'biggestCategory', categoryId: 'odd'}), iconOf)).toBe('badge-percent');
  expect(tileIcon(tile({kind: 'biggestCategory', categoryId: 'none'}), iconOf)).toBe('badge-percent');
});
