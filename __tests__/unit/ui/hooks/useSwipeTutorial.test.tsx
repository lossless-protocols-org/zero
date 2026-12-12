/**
 * The swipe tip (design audit 2026-12, NEW-15, with X18): it was marked seen
 * only on an explicit dismiss, so a demo that played to the end without a tap
 * ran again on every visit. It is now marked seen once its demo has run, and
 * on the first real swipe.
 */
import {act, renderHook} from '@testing-library/react-native';
import type {SwipeableMethods} from 'react-native-gesture-handler/ReanimatedSwipeable';
import {useSwipeTutorial} from '../../../../src/ui/hooks/useSwipeTutorial';
import {markSwipeOpen} from '../../../../src/ui/hooks/useSwipeOpen';
import {StorageService} from '../../../../src/platform/storage';

jest.mock('../../../../src/ui/hooks/usePreference', () => ({usePreference: () => true}));

const KEY = 'swipe_tutorial_seen_home';

const fakeRow = (): SwipeableMethods => ({
  openLeft: jest.fn(),
  openRight: jest.fn(),
  close: jest.fn(),
  reset: jest.fn(),
});

beforeEach(() => {
  jest.useFakeTimers();
  StorageService.setBoolean(KEY, false);
});
afterEach(() => jest.useRealTimers());

it('marks the tip seen once its demo has run to the end, with no tap', async () => {
  const {result} = await renderHook(() => useSwipeTutorial({screen: 'home', itemCount: 3}));
  result.current.tutorialRef.current = fakeRow();
  await act(() => jest.advanceTimersByTime(600 + 1));
  expect(StorageService.getBoolean(KEY)).toBe(false);
  await act(() => jest.advanceTimersByTime(2000));
  expect(StorageService.getBoolean(KEY)).toBe(true);
  // The tip stays on screen for this visit; it is the next visit that does not show it.
  expect(result.current.shouldShowTutorial).toBe(true);
});

it('marks the tip seen on the first real swipe, before the demo starts', async () => {
  await renderHook(() => useSwipeTutorial({screen: 'home', itemCount: 3}));
  const row = {};
  await act(() => markSwipeOpen(row, true));
  expect(StorageService.getBoolean(KEY)).toBe(true);
  await act(() => markSwipeOpen(row, false));
});

it('does not count the demo’s own swipe as the user’s', async () => {
  const {result} = await renderHook(() => useSwipeTutorial({screen: 'home', itemCount: 3}));
  const demoRow = {};
  result.current.tutorialRef.current = {...fakeRow(), openLeft: jest.fn(() => markSwipeOpen(demoRow, true))};
  await act(() => jest.advanceTimersByTime(600 + 1));
  expect(StorageService.getBoolean(KEY)).toBe(false);
  await act(() => markSwipeOpen(demoRow, false));
});
