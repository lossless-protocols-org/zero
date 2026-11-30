import {useSyncExternalStore} from 'react';

/**
 * Whether any list row has its swipe actions open (HOME-1, QA 2026-11-23).
 * A row low on the screen opens its Delete in the bottom-end corner, under
 * the floating add button, so a tap on Delete opened Add instead. While a row
 * is open the add button steps aside (AddFab), and comes back when it closes.
 */
const openRows = new Set<object>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach(listener => listener());

/** A row (by its own identity) opened (`true`) or closed (`false`); a closed row that unmounts calls it too. */
export const markSwipeOpen = (row: object, open: boolean): void => {
  const had = openRows.has(row);
  if (open === had) {
    return;
  }
  if (open) {
    openRows.add(row);
  } else {
    openRows.delete(row);
  }
  notify();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const anyOpen = () => openRows.size > 0;

/** True while any row's swipe actions are open. */
export const useAnySwipeOpen = (): boolean => useSyncExternalStore(subscribe, anyOpen, anyOpen);
