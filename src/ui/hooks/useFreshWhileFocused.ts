import {useCallback, useRef, useSyncExternalStore} from 'react';
import {AppState, type NativeEventSubscription} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {observeTables, type WatchedTable} from '../../data/services/tableChanges';
import {parseDate, shiftIsoDay, todayIsoDay} from '../../domain/dates';
import type {IsoDay} from '../../domain/types';
import {forgetDisplayDateFormatters} from '../../platform/dateFormat';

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

const DAY_MS = 24 * 60 * 60 * 1000;
/** Past Hermes's kDSTDeltaMs (19 days): each probe lands beyond every interval the cache holds. */
const ZONE_PROBE_STEP_MS = 20 * DAY_MS;
/**
 * Far enough ahead that no date zero shows is cached there. The furthest probe is 400 + 39 × 20
 * days (about 3.2 years) ahead, so it stays before 2038-01-19 (int32 seconds, the armeabi-v7a
 * build) until late 2034; 40 distinct probes are far more than the cache's few intervals need.
 */
const ZONE_PROBE_FROM_MS = 400 * DAY_MS;
const ZONE_PROBES = 40;
let zoneProbe = 0;

/**
 * Lets the JS engine notice a time zone that moved while zero was in the background (A-22; the
 * cause as read from Hermes's source, not yet proven on a device: one discarded Date read, kept
 * as a cheap guard while the device pass decides; see reports/REVIEW-delta.md M1). Hermes caches the local-time offset (LocalTimeOffsetCache) and answers a read near a cached
 * time, such as now, from the cache without asking the OS; React Native 0.88 never calls the
 * runtime's resetTimezoneCache(). Only a cache miss asks the OS, which then marks the cache stale,
 * and the read after it starts afresh. So one local-time read of a time no one has read (a step
 * further out each call) comes before the day is read. Back from a 13-hour move, Home otherwise
 * kept the old day as Today and the old month as current (device pass 2026-12-13).
 */
const noticeZoneMove = (): void => {
  const at = Date.now() + ZONE_PROBE_FROM_MS + (zoneProbe % ZONE_PROBES) * ZONE_PROBE_STEP_MS;
  zoneProbe += 1;
  new Date(at).getTimezoneOffset();
};

const tellDay = (): void => {
  noticeZoneMove();
  // The display formatters fixed their zone when made: the next label makes them in the zone of now (W8 Android).
  forgetDisplayDateFormatters();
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
