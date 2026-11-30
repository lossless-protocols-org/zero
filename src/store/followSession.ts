import type {AppDispatch} from './store';
import {fetchCategories} from './slices/categoryDataSlice';
import {fetchCurrency} from './slices/currencyDataSlice';
import {fetchUserData} from './slices/userIdSlice';
import {monthStartChanged} from './monthStartChanged';
import {subscribeMonthStartDay} from '../pro/monthStart';
import {observeTables, type WatchedTable} from '../data/services/tableChanges';
import {isOnboardedPreference} from '../platform/onboarding';

/** Session data, the table it comes from, and how to read it again. */
const FOLLOWED: ReadonlyArray<{table: WatchedTable; read: (dispatch: AppDispatch) => unknown}> = [
  {table: 'categories', read: dispatch => dispatch(fetchCategories())},
  {table: 'currencies', read: dispatch => dispatch(fetchCurrency())},
  // P11: the user row holds the day their month starts on; reading it again tells src/pro/monthStart.ts.
  {table: 'users', read: dispatch => dispatch(fetchUserData())},
];

/**
 * Keeps the session's shared data (the categories and the currency, which
 * every screen reads) equal to the database while the session runs: after
 * any write to their table, whoever wrote it, they are read again (audit
 * 2026-11-08, Appendix A: "refresh-after-write is a manual contract"). Forms
 * no longer refetch them, and Settings no longer patches the currency into
 * the store by hand. Screen data (a month, a day, debts) is kept fresh by
 * the screen showing it (ui/hooks/useFreshWhileFocused). The user row is
 * followed for the day their month starts on (3.0, P11).
 *
 * Writes in the same tick are read once. Stops by itself when the session
 * ends (the onboarded flag is cleared). Returns the function that stops.
 */
export const followSession = (dispatch: AppDispatch): (() => void) => {
  const stops = FOLLOWED.map(({table, read}) => {
    let first = true;
    let pending: ReturnType<typeof setTimeout> | null = null;
    const subscription = observeTables([table]).subscribe(() => {
      if (first) {
        first = false; // the watch's first emission: the session was just loaded
        return;
      }
      pending ??= setTimeout(() => {
        pending = null;
        read(dispatch); // a failed read is logged and surfaced by thunkRejectionMiddleware
      }, 0);
    });
    return () => {
      subscription.unsubscribe();
      if (pending !== null) {
        clearTimeout(pending);
      }
    };
  });
  // P11: when the day months start on moves (a new day in Settings, or Pro turning on or off),
  // every month in the store was read for the old boundaries: drop them and show today's month.
  // The screens read again by themselves (useMonthView and the rest depend on the day).
  stops.push(subscribeMonthStartDay(() => dispatch(monthStartChanged())));
  let stopped = false;
  const stop = () => {
    if (!stopped) {
      stopped = true;
      stops.forEach(each => each());
    }
  };
  // The session ends the moment the flag is cleared (Delete all data), not a
  // render later when App's effect cleans up: a read already queued by the
  // wipe would find no user row and show "your profile couldn't be found"
  // over the Welcome screen (SET-1).
  stops.push(
    isOnboardedPreference.subscribe(() => {
      if (!isOnboardedPreference.get()) {
        stop();
      }
    }),
  );
  return stop;
};
