import {useCallback, useEffect, useRef, useState} from 'react';
import {AccessibilityInfo, type NativeScrollEvent, type NativeSyntheticEvent} from 'react-native';
import {appendErrorLog} from '../../platform/errorLog';

/** After this long with no scroll the list is at rest, and the button comes back. @internal (read by its test) */
export const FAB_REST_MS = 600;
/** A move smaller than this is a finger's jitter, not a direction. */
const SLOP = 8;

/**
 * The add button steps aside while a list scrolls down (design audit
 * 2026-12, X17): it covered the amounts at the end of the rows. It comes back
 * on scroll up, at the top, and once the list is at rest. With a screen
 * reader on it never goes, so it can always be reached. Give `onScroll` and
 * `scrollEventThrottle` to the list, and `fabAway` to AddFab's `scrolledAway`.
 */
export const useFabScroll = () => {
  const [away, setAway] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const lastY = useRef(0);
  const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then(enabled => {
        if (live) {
          setScreenReader(enabled);
        }
      })
      .catch((error: unknown) => {
        // Unknown: the button keeps fading, and the trace is kept.
        appendErrorLog(error, false);
      });
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => {
      live = false;
      subscription.remove();
      if (restTimer.current) {
        clearTimeout(restTimer.current);
      }
    };
  }, []);

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = event.nativeEvent.contentOffset.y;
    const moved = y - lastY.current;
    if (Math.abs(moved) < SLOP && y > 0) {
      return;
    }
    lastY.current = y;
    if (restTimer.current) {
      clearTimeout(restTimer.current);
    }
    restTimer.current = setTimeout(() => setAway(false), FAB_REST_MS);
    setAway(y > 0 && moved > 0);
  }, []);

  return {fabAway: away && !screenReader, onScroll, scrollEventThrottle: 16};
};
