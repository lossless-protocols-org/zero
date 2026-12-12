import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {AccessibilityInfo, AppState, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {appendErrorLog} from '../../platform/errorLog';
import {gs} from '../globalStyles';

/** How long Undo stays (owner ruling D-N: 8–10 s), unless the user moves on first. */
const UNDO_WINDOW_MS = 8000;
/** A screen reader needs time to hear the strip and reach Undo (M29): today's longer window stays. */
const SCREEN_READER_UNDO_WINDOW_MS = 20000;
/** How long a deleted row stays hidden after its delete is written, while the lists read again. */
const GONE_FOR_MS = 5000;

/**
 * Something the user just did that Undo can take back (R1, R2, R5; owner
 * ruling D-N). A delete of a single entry is deferred: `commit` writes it
 * when the window closes, and lists hide `hides` meanwhile. A write already
 * made (a Coming-up Paid) has `undo` instead, which reverses it.
 */
export interface UndoOffer {
  /** What the strip says: "Deleted 'Zepto' ₹223". */
  message: string;
  /** The Undo button's name for a screen reader: "Undo deleting 'Zepto' ₹223". */
  undoLabel: string;
  /** What is said aloud when the strip appears. */
  announce: string;
  /** The row id lists hide while the delete waits, and until it is written and read away. */
  hides?: string;
  /** Writes the deferred delete. */
  commit?: () => Promise<void>;
  /** Reverses a write already made. */
  undo?: () => Promise<void>;
  /** `commit` or `undo` threw: the row is already back in the lists. Record and tell the user. */
  onFailed: (error: unknown) => Promise<void>;
  /**
   * Offered by a screen that is going back (an edit screen's Delete): the
   * strip survives that one navigation and shows on the screen it returns to.
   */
  leaving?: boolean;
}

interface UndoContextType {
  /** Shows the strip; whatever it showed before is committed first (the next action). */
  offer: (offer: UndoOffer) => void;
  /** Row ids every list leaves out. */
  hidden: ReadonlySet<string>;
  /** Whether the strip is up. */
  showing: boolean;
  /** How far the add button lifts to sit above the strip while it is up (owner ruling C22); 0 otherwise. */
  fabLift: number;
}

const NONE: ReadonlySet<string> = new Set();

const UndoContext = createContext<UndoContextType>({
  offer: () => undefined,
  hidden: NONE,
  showing: false,
  fabLift: 0,
});

/** The strip as drawn at the default text size (UndoBar: 36 pt button, 10 pt above and below). */
const STRIP_HEIGHT = 56;
/** Room between the strip's top and the lifted add button. */
const FAB_GAP = 12;

/** What the strip is drawn with (ui/molecules/UndoBar), handed in as DialogView is: a context draws no molecule. */
export interface UndoBarProps {
  message: string;
  undoLabel: string;
  onUndo: () => void;
  /** From the screen's bottom edge: clear of the tab bar where one is shown. */
  bottom: number;
  /** The strip's drawn height, so the add button can lift clear of it (C22): larger text makes it taller. */
  onHeight?: (height: number) => void;
}

/** The one undo host (R5): any screen offers, every list hides, one strip shows. */
export const useUndo = (): UndoContextType => useContext(UndoContext);

// The navigator tells the host where the user is (App's NavigationContainer onReady and onStateChange).
const routeListeners = new Set<(routeKey: string | undefined, tabBarShown: boolean) => void>();

/**
 * Where the user is: the focused screen's key, and whether the tab bar is shown under it. Told
 * once the navigator is ready and on every state change; the host commits once the user has
 * moved to another screen, and places the strip clear of the tab bar only where there is one.
 */
export const undoOnNavigation = (routeKey: string | undefined, tabBarShown = false): void => {
  routeListeners.forEach(listener => listener(routeKey, tabBarShown));
};

interface Open {
  offer: UndoOffer;
  timer: ReturnType<typeof setTimeout>;
  /** The screen it shows on; undefined until a leaving offer has landed on its screen. */
  routeKey: string | undefined;
  awaitingLanding: boolean;
}

/**
 * Holds at most one undo at a time. It closes, committing a deferred delete,
 * when its window runs out, when another is offered, when the user moves to
 * another screen, and when the app leaves the foreground (a kill there would
 * otherwise bring the row back on the next launch). Undo cancels the delete,
 * or reverses the write.
 */
export const UndoProvider = ({
  children,
  Bar,
  barBottom,
}: {
  children: ReactNode;
  Bar: React.ComponentType<UndoBarProps>;
  /** Where the strip sits for a bottom safe-area inset, with or without the tab bar (navigation/tabBarLayout). */
  barBottom: (insetBottom: number, tabBarShown: boolean) => number;
}) => {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<UndoOffer | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(NONE);
  const current = useRef<Open | null>(null);
  const lastRoute = useRef<string | undefined>(undefined);
  const [tabBarShown, setTabBarShown] = useState(false);
  const [stripHeight, setStripHeight] = useState(STRIP_HEIGHT);
  const screenReader = useRef(false);
  const gone = useRef(new Set<ReturnType<typeof setTimeout>>());

  const hide = useCallback((id: string) => setHidden(prev => new Set([...prev, id])), []);
  const show = useCallback(
    (id: string) =>
      setHidden(prev => {
        if (!prev.has(id)) {
          return prev;
        }
        const next = new Set(prev);
        next.delete(id);
        return next;
      }),
    [],
  );

  /** Closes the open undo: commits a deferred delete, or keeps a write as made. */
  const settle = useCallback(() => {
    const was = current.current;
    if (!was) {
      return;
    }
    clearTimeout(was.timer);
    current.current = null;
    setOpen(null);
    const {offer} = was;
    if (!offer.commit) {
      return;
    }
    const id = offer.hides;
    offer
      .commit()
      .then(() => {
        if (id !== undefined) {
          // Hidden a little longer, while the lists read the table again.
          const timer = setTimeout(() => {
            gone.current.delete(timer);
            show(id);
          }, GONE_FOR_MS);
          gone.current.add(timer);
        }
      })
      .catch(async (error: unknown) => {
        // The row comes back (only this one) and the user is told: a delete that quietly did
        // nothing is the worst outcome.
        if (id !== undefined) {
          show(id);
        }
        try {
          await offer.onFailed(error);
        } catch (reportError) {
          appendErrorLog(reportError, false);
        }
      });
  }, [show]);

  const offer = useCallback(
    (next: UndoOffer) => {
      settle();
      if (next.hides !== undefined) {
        hide(next.hides);
      }
      const timer = setTimeout(settle, screenReader.current ? SCREEN_READER_UNDO_WINDOW_MS : UNDO_WINDOW_MS);
      current.current = {
        offer: next,
        timer,
        routeKey: next.leaving ? undefined : lastRoute.current,
        awaitingLanding: next.leaving === true,
      };
      setOpen(next);
      AccessibilityInfo.announceForAccessibility(next.announce);
    },
    [settle, hide],
  );

  const undo = useCallback(() => {
    const was = current.current;
    if (!was) {
      return;
    }
    clearTimeout(was.timer);
    current.current = null;
    setOpen(null);
    const {offer: taken} = was;
    if (taken.hides !== undefined) {
      show(taken.hides);
    }
    taken.undo?.().catch(async (error: unknown) => {
      try {
        await taken.onFailed(error);
      } catch (reportError) {
        appendErrorLog(reportError, false);
      }
    });
  }, [show]);

  // Moving to another screen is the next action: the delete is written.
  useEffect(() => {
    const listener = (routeKey: string | undefined, onTabs: boolean) => {
      lastRoute.current = routeKey;
      setTabBarShown(onTabs);
      const was = current.current;
      if (!was) {
        return;
      }
      if (was.awaitingLanding || was.routeKey === undefined) {
        // An edit screen's own going back: the strip now belongs to the screen it returned to.
        // Or the offer came before the navigator said where the user is: the first place it
        // hears of is the screen it was made on, so a state change there is not a move.
        was.awaitingLanding = false;
        was.routeKey = routeKey;
        return;
      }
      if (routeKey !== was.routeKey) {
        settle();
      }
    };
    routeListeners.add(listener);
    return () => {
      routeListeners.delete(listener);
    };
  }, [settle]);

  // Anything but 'active' counts: iOS can kill from the app switcher straight after 'inactive'.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        settle();
      }
    });
    return () => subscription.remove();
  }, [settle]);

  useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then(enabled => {
        if (live) {
          screenReader.current = enabled;
        }
      })
      .catch((error: unknown) => {
        // Unknown: keep the shorter window, but leave a trace.
        appendErrorLog(error, false);
      });
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', enabled => {
      screenReader.current = enabled;
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);

  // The host going away (the app closing its tree) writes what is pending, never drops it.
  useEffect(() => {
    const timers = gone.current;
    return () => {
      settle();
      timers.forEach(clearTimeout);
    };
  }, [settle]);

  // C22: the strip and the add button share the bottom corner, so the button lifts above the strip.
  // Both sit at about the same distance from the screen's bottom (tabBarLayout.undoBarBottom, FabCorner).
  const fabLift = open !== null ? stripHeight + FAB_GAP : 0;
  const value = useMemo(() => ({offer, hidden, showing: open !== null, fabLift}), [offer, hidden, open, fabLift]);

  return (
    <UndoContext.Provider value={value}>
      <View style={gs.flex1}>
        {children}
        {open ? (
          <Bar
            message={open.message}
            undoLabel={open.undoLabel}
            onUndo={undo}
            bottom={barBottom(insets.bottom, tabBarShown)}
            onHeight={setStripHeight}
          />
        ) : null}
      </View>
    </UndoContext.Provider>
  );
};
