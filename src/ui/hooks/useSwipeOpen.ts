import {useCallback, useContext, useSyncExternalStore} from 'react';
import {NavigationRouteContext} from '@react-navigation/native';
import {currentNavigationState} from '../../platform/navigationUtils';

/**
 * Whether any list row has its swipe actions open (HOME-1, QA 2026-11-23).
 * A row low on the screen opens its Delete in the bottom-end corner, under
 * the floating add button, so a tap on Delete opened Add instead. While a row
 * is open the add button steps aside (AddFab), and comes back when it closes.
 *
 * F107 (manual 2026-12): a row stays open in a tab that is no longer shown, so
 * each open row keeps the screen it was opened on, and an add button only steps
 * aside for rows on its own screen. Without a navigator (or a screen) every row counts.
 */
const openRows = new Map<object, string | undefined>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach(listener => listener());

/** The navigation state as far as this needs it: a focused route at each level. */
interface NavLevel {
  index?: number;
  routes: readonly {key?: string; state?: NavLevel}[];
}

/** The key of the screen shown now: the focused route at the deepest level. */
const shownScreenKey = (): string | undefined => {
  let level: NavLevel | undefined = currentNavigationState();
  let key: string | undefined;
  while (level) {
    const route = level.routes[level.index ?? 0];
    key = route?.key;
    level = route?.state;
  }
  return key;
};

/** A row (by its own identity) opened (`true`) or closed (`false`); a closed row that unmounts calls it too. */
export const markSwipeOpen = (row: object, open: boolean): void => {
  const had = openRows.has(row);
  if (open === had) {
    return;
  }
  if (open) {
    openRows.set(row, shownScreenKey());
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

/** True while a row's swipe actions are open on the screen this is drawn on. */
export const useAnySwipeOpen = (): boolean => {
  const here = useContext(NavigationRouteContext)?.key;
  const openHere = useCallback(() => {
    for (const screenKey of openRows.values()) {
      if (here === undefined || screenKey === undefined || screenKey === here) {
        return true;
      }
    }
    return false;
  }, [here]);
  return useSyncExternalStore(subscribe, openHere, openHere);
};
