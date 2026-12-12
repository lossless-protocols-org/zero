import {useCallback, useRef, useSyncExternalStore} from 'react';
import {AppState, type NativeEventSubscription} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {observeTables, type WatchedTable} from '../../data/services/tableChanges';
import {parseDate, shiftIsoDay, todayIsoDay} from '../../domain/dates';
import type {IsoDay} from '../../domain/types';

/**
 * The day clock (B10, F109b): whoever listens hears when the local day may
 * have changed, at midnight (one timeout to the next local midnight, armed
 * only while someone listens) and on every return to the foreground (a
 * phone asleep past midnight runs no timer). Listeners compare the day
 * themselves; a return within the same day changes nothing.
 */
const dayListeners = new Set<() => void>();
let midnight: ReturnType<typeof setTimeout> | undefined;
let foreground: NativeEventSubscription | undefined;

/** A little past midnight, so the timeout never lands a moment before it. */
const AFTER_MIDNIGHT_MS = 50;

/** Until the next local midnight; the day's boundary comes from domain/dates. */
const msToNextDay = (): number => parseDate(shiftIsoDay(todayIsoDay(), 1)).valueOf() - Date.now() + AFTER_MIDNIGHT_MS;

const tellDay = (): void => {
  armMidnight();
  // A copy: a listener's re-render can unsubscribe and subscribe again, and a Set's forEach visits
  // entries added during it, so telling the live set could run without end.
  [...dayListeners].forEach(listener => listener());
};

const armMidnight = (): void => {
  clearTimeout(midnight);
  midnight = setTimeout(tellDay, msToNextDay());
};

/** Calls `listener` when the day may have changed; returns the unsubscribe. */
const subscribeDay = (listener: () => void): (() => void) => {
  dayListeners.add(listener);
  if (dayListeners.size === 1) {
    armMidnight();
    foreground = AppState.addEventListener('change', state => {
      if (state === 'active') {
        tellDay();
      }
    });
  }
  return () => {
    dayListeners.delete(listener);
    if (dayListeners.size === 0) {
      clearTimeout(midnight);
      midnight = undefined;
      foreground?.remove();
      foreground = undefined;
    }
  };
};

/**
 * Today's local day, `YYYY-MM-DD`, that redraws its screen when the day
 * changes: at midnight with the app open, and on a return from the
 * background on a new day. Read it instead of `todayIsoDay()` in render.
 */
export const useToday = (): IsoDay => useSyncExternalStore(subscribeDay, todayIsoDay, todayIsoDay);

/**
 * The one way a screen keeps what it shows up to date (audit 2026-11-08,
 * Appendix A: "refresh-after-write is a manual contract", "two refresh models
 * for one figure"): `read` runs when the screen gains focus, and again after
 * every write to `tables` while it stays focused, whoever wrote: a form on
 * top of it, a swipe-delete in it, the quick-add sheet over the app, the
 * widget's queue. A writer no longer has to know which screens to refetch,
 * and a screen behind another one does no work until it is shown again.
 *
 * It runs again, too, when the day changes while the screen is focused
 * (midnight, or a return from the background on a new day): what "today"
 * and "this month" hold has moved (B10, F109b).
 *
 * Writes that land in the same tick are read once. `read` must be stable
 * (useCallback) and safe to call while an earlier read is still in flight:
 * the store's per-request guards keep the newest.
 */
export const useFreshWhileFocused = (read: () => void, tables: readonly WatchedTable[]): void => {
  // Re-subscribe when the set of tables changes, not when a caller passes a new array with the same tables.
  const tablesKey = tables.join(',');
  const tablesRef = useRef(tables);
  tablesRef.current = tables;
  useFocusEffect(
    useCallback(() => {
      read();
      let first = true;
      let pending: ReturnType<typeof setTimeout> | null = null;
      const readSoon = () => {
        pending ??= setTimeout(() => {
          pending = null;
          read();
        }, 0);
      };
      // The watch emits once on subscribe: that is the focus read above.
      const subscription = observeTables(tablesRef.current).subscribe(() => {
        if (first) {
          first = false;
          return;
        }
        readSoon();
      });
      let day = todayIsoDay();
      const unsubscribeDay = subscribeDay(() => {
        const now = todayIsoDay();
        if (now !== day) {
          day = now;
          readSoon();
        }
      });
      return () => {
        subscription.unsubscribe();
        unsubscribeDay();
        if (pending !== null) {
          clearTimeout(pending);
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- tablesKey is `tables` by value (read through the ref)
    }, [read, tablesKey]),
  );
};
