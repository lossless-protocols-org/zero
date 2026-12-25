import {useContext, useEffect, useRef, useState} from 'react';
import {NavigationContext} from '@react-navigation/native';
import {StorageService} from '../../platform/storage';

/** One count per hint, local to this install and never in a backup; "Delete all data" removes it (storageInventory). */
const HINT_SEEN_KEY_PREFIX = 'hint_seen_';

const seenCount = (key: string): number => StorageService.getNumber(key) ?? 0;

/**
 * Which view of its screen this is for the hint `id` (1 the first time), for
 * HintDisclosure (P5-T5). A view is a focus of the screen, not a render: the
 * count goes up when the screen comes into focus and stays put while it is
 * shown, so a hint never folds away mid-view. Outside a navigator (a sheet,
 * which the app opens above the screens) a mount is a view. `counting` false
 * (the hint is not shown, `showFor`) counts nothing, and turning it back on
 * within the same view does not count again (F149: a gap hint shown and
 * hidden as the owner types is one view).
 */
export const useHintSeen = (id: string, counting = true): number => {
  const key = HINT_SEEN_KEY_PREFIX + id;
  // The view this mount is about to count, so the first frame already draws the right state.
  const [view, setView] = useState(() => seenCount(key) + 1);
  const navigation = useContext(NavigationContext);
  // The hint this view has counted already, if any: cleared when the screen loses focus.
  const countedInView = useRef<string | null>(null);

  useEffect(() => {
    if (!counting) {
      return undefined;
    }
    const count = () => {
      if (countedInView.current === key) {
        return;
      }
      countedInView.current = key;
      const next = seenCount(key) + 1;
      StorageService.setNumber(key, next);
      setView(next);
    };
    if (!navigation) {
      count();
      return undefined;
    }
    // As useFocusEffect: once if focused now, then on each new focus after a blur.
    let focused = navigation.isFocused();
    if (focused) {
      count();
    }
    const offFocus = navigation.addListener('focus', () => {
      if (!focused) {
        focused = true;
        count();
      }
    });
    const offBlur = navigation.addListener('blur', () => {
      focused = false;
      countedInView.current = null;
    });
    return () => {
      offFocus();
      offBlur();
    };
  }, [counting, key, navigation]);

  return view;
};
