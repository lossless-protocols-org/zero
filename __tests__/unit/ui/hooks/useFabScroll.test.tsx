/**
 * The add button steps aside on scroll (design audit 2026-12, X17; B1): at
 * rest and mid-scroll it covered the amount column at the end of each row.
 * It now fades away while the list scrolls down, and comes back on scroll
 * up, at the top, or once the list is at rest. With a screen reader on it
 * never goes away, so it can always be reached.
 */
import {act, renderHook} from '@testing-library/react-native';
import {AccessibilityInfo, type NativeScrollEvent, type NativeSyntheticEvent} from 'react-native';
import {FAB_REST_MS, useFabScroll} from '../../../../src/ui/hooks/useFabScroll';

const at = (y: number) => ({nativeEvent: {contentOffset: {x: 0, y}}}) as NativeSyntheticEvent<NativeScrollEvent>; // only the offset is read

let readerOn = false;
beforeEach(() => {
  jest.useFakeTimers();
  readerOn = false;
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockImplementation(async () => readerOn);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('goes away on scroll down and comes back on scroll up', async () => {
  const {result} = await renderHook(() => useFabScroll());
  expect(result.current.fabAway).toBe(false);
  await act(async () => result.current.onScroll(at(120)));
  expect(result.current.fabAway).toBe(true);
  await act(async () => result.current.onScroll(at(80)));
  expect(result.current.fabAway).toBe(false);
});

it('comes back once the list is at rest', async () => {
  const {result} = await renderHook(() => useFabScroll());
  await act(async () => result.current.onScroll(at(120)));
  expect(result.current.fabAway).toBe(true);
  await act(async () => jest.advanceTimersByTime(FAB_REST_MS));
  expect(result.current.fabAway).toBe(false);
});

it('ignores a jitter of a few points', async () => {
  const {result} = await renderHook(() => useFabScroll());
  await act(async () => result.current.onScroll(at(3)));
  expect(result.current.fabAway).toBe(false);
});

it('never goes away while a screen reader is on', async () => {
  readerOn = true;
  const {result} = await renderHook(() => useFabScroll());
  await act(async () => Promise.resolve());
  await act(async () => result.current.onScroll(at(300)));
  expect(result.current.fabAway).toBe(false);
});
