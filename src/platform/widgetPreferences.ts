import {booleanValue, createMmkvPreference, wholeNumber} from './mmkvPreference';
import {StorageService} from './storage';

/**
 * Settings → "Show amounts on widgets" (2.8). Off: the snapshot the app
 * writes for the widget carries "••••" instead of every figure, so amounts
 * never reach the widget's storage at all, not merely hidden on screen.
 */
export const widgetAmountsPreference = createMmkvPreference('widgetShowAmounts', booleanValue, true);

/**
 * The keyboard's height the last time the quick-add sheet opened (2.8), in
 * dp. The sheet lays itself out at this height before the keyboard has
 * finished opening, so it rises once with the keyboard instead of jumping
 * after it. 0 until first measured.
 */
export const quickAddKeyboardHeight = createMmkvPreference('quickAddKeyboardHeight', wholeNumber, 0);

const MERGED_CATEGORIES_KEY = 'widgetMergedCategories';
/** Merges remembered; merges are rare, and an entry waits in the queue only until zero next opens. */
const MERGED_CATEGORIES_KEPT = 200;

const readMergedCategories = (): Record<string, string> => {
  try {
    const parsed: unknown = JSON.parse(StorageService.getItemSync(MERGED_CATEGORIES_KEY) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter((pair): pair is [string, string] => typeof pair[1] === 'string'),
    );
  } catch {
    return {};
  }
};

/**
 * A category merged into another (audit 2026-11-29, widget low). The merge
 * destroys the merged-away row, so an entry the widget queued for it before
 * the merge would otherwise land in the first active category.
 */
export const noteMergedCategory = (fromId: string, intoId: string): void => {
  const merged = readMergedCategories();
  delete merged[fromId];
  merged[fromId] = intoId;
  const kept = Object.entries(merged).slice(-MERGED_CATEGORIES_KEPT);
  StorageService.setItemSync(MERGED_CATEGORIES_KEY, JSON.stringify(Object.fromEntries(kept)));
};

/** The category `id` now lives in: itself, or where its merges led (A into B, then B into C, is C). */
export const mergedCategoryOf = (id: string): string => {
  const merged = readMergedCategories();
  const seen = new Set<string>();
  let current = id;
  for (let next = merged[current]; next !== undefined && !seen.has(current); next = merged[current]) {
    seen.add(current);
    current = next;
  }
  return current;
};
