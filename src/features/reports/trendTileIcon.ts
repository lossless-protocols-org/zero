import type {TrendTile} from '../../domain/trendTiles';
import {isValidIconName, type IconName} from '../../ui/atoms/IconRegistry';

/**
 * What a "Stood out" tile leads with (owner walk 2026-12-12): a lucide icon
 * that says what the tile is about, in place of the ▲ / ▼ text glyphs. It is
 * drawn in the tile's own tone (only Kept is good, only spending past money in
 * is bad); a direction is the arrow's shape, never red or green, so spending
 * less is never drawn red. `iconOf` gives a category's own icon ('' for none).
 */
export const tileIcon = (tile: TrendTile, iconOf: (categoryId: string) => string): IconName => {
  switch (tile.kind) {
    case 'keptShare':
    case 'keptShareChange':
      return 'piggy-bank';
    case 'spentMoreThanReceived':
      return 'alert-triangle';
    case 'biggestCategory': {
      const own = iconOf(tile.categoryId);
      return isValidIconName(own) ? own : 'badge-percent';
    }
    case 'lowestSpending':
      return 'trending-down';
    case 'highestSpending':
      return 'trending-up';
    case 'spendingAgainstUsual':
    case 'categoryAgainstUsual':
      return tile.direction === 'up' ? 'trending-up' : 'trending-down';
  }
};
