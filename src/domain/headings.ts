/** One of the owner's headings with the items under it, in the order they were met. */
export interface HeadingGroup<T> {
  key: string;
  /** The first spelling met ("Savings" before "savings"). */
  label: string;
  items: T[];
}

/**
 * Groups items under the owner's headings (design audit 2026-12, M4): one
 * heading per `keyOf(label)` whatever its case or spacing, labelled with the
 * first spelling met; headings in first-met order, items in theirs. Money
 * and Debts both group this way.
 */
export const groupByHeading = <T>(
  items: readonly T[],
  keyOf: (label: string) => string,
  labelOf: (item: T) => string,
): HeadingGroup<T>[] => {
  const byKey = new Map<string, HeadingGroup<T>>();
  for (const item of items) {
    const label = labelOf(item);
    const key = keyOf(label);
    const group = byKey.get(key);
    if (group) {
      group.items.push(item);
    } else {
      byKey.set(key, {key, label, items: [item]});
    }
  }
  return [...byKey.values()];
};
