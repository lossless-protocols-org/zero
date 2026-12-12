/**
 * The one undo host (design audit 2026-12, R1, R2, R5; owner ruling D-N): a
 * single entry deleted has no confirm, but an 8 s undo that names the row and
 * stays until the next action. Another undo, a move to another screen, or the
 * app leaving the foreground writes the pending delete; a delete offered by
 * an edit screen survives its own going back. Before this the window was 3 s
 * and lived in each list, so a delete from an edit screen had no undo at all.
 *
 * Tickets: M29 (a screen-reader user's longer window).
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import {AccessibilityInfo, AppState, Platform, StyleSheet, Text, type AppStateStatus} from 'react-native';
import {undoBarBottom} from '../../../../src/navigation/tabBarLayout';
import {undoOnNavigation, useUndo, type UndoOffer} from '../../../../src/ui/context/UndoContext';
import {appendErrorLog} from '../../../../src/platform/errorLog';
import {renderInApp} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/platform/errorLog', () => ({appendErrorLog: jest.fn()}));

let api: ReturnType<typeof useUndo>;
const Probe = () => {
  api = useUndo();
  return <Text>{`hidden: ${[...api.hidden].join(',')}`}</Text>;
};

const deleteOf = (id: string, more: Partial<UndoOffer> = {}) => {
  const commit = jest.fn(() => Promise.resolve());
  const onFailed = jest.fn(() => Promise.resolve());
  const offer: UndoOffer = {
    message: `Deleted '${id}' ₹223`,
    undoLabel: `Undo deleting '${id}' ₹223`,
    announce: `Deleted '${id}' ₹223. Undo is available.`,
    hides: id,
    commit,
    onFailed,
    ...more,
  };
  return {offer, commit, onFailed};
};

const mount = async () => {
  await renderInApp(<Probe />);
  await act(() => Promise.resolve()); // the screen-reader query lands
};
const elapse = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  (appendErrorLog as jest.Mock).mockClear(); // jest.mock above makes it a jest.fn
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('names the row, hides it, and writes the delete at 8 s, not at 3 s', async () => {
  await mount();
  const zepto = deleteOf('Zepto');
  await act(() => api.offer(zepto.offer));
  expect(screen.getByText("Deleted 'Zepto' ₹223")).toBeTruthy();
  expect(screen.getByRole('button', {name: "Undo deleting 'Zepto' ₹223"})).toBeTruthy();
  expect(api.hidden.has('Zepto')).toBe(true);
  await elapse(3000);
  expect(zepto.commit).not.toHaveBeenCalled();
  await elapse(5000);
  expect(zepto.commit).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('undo-card')).toBeNull();
  // Still hidden while the lists read the table again.
  expect(api.hidden.has('Zepto')).toBe(true);
});

it('Undo puts the row back and writes nothing', async () => {
  await mount();
  const zepto = deleteOf('Zepto');
  await act(() => api.offer(zepto.offer));
  await fireEvent.press(screen.getByRole('button', {name: "Undo deleting 'Zepto' ₹223"}));
  expect(api.hidden.has('Zepto')).toBe(false);
  await elapse(10_000);
  expect(zepto.commit).not.toHaveBeenCalled();
});

it('a second delete writes the first at once and shows the second', async () => {
  await mount();
  const first = deleteOf('Zepto');
  const second = deleteOf('Metro');
  await act(() => api.offer(first.offer));
  await act(() => api.offer(second.offer));
  expect(first.commit).toHaveBeenCalledTimes(1);
  expect(second.commit).not.toHaveBeenCalled();
  expect(screen.getByText("Deleted 'Metro' ₹223")).toBeTruthy();
});

it('moving to another screen writes the delete; the screen it was made on does not', async () => {
  await mount();
  await act(() => undoOnNavigation('home'));
  const zepto = deleteOf('Zepto');
  await act(() => api.offer(zepto.offer));
  await act(() => undoOnNavigation('home'));
  expect(zepto.commit).not.toHaveBeenCalled();
  await act(() => undoOnNavigation('reports'));
  expect(zepto.commit).toHaveBeenCalledTimes(1);
});

it("an edit screen's delete survives its own going back, and shows on the list it returns to", async () => {
  await mount();
  await act(() => undoOnNavigation('refund-screen'));
  const refund = deleteOf('Refund', {leaving: true});
  await act(() => api.offer(refund.offer));
  await act(() => undoOnNavigation('home')); // goBack()
  expect(refund.commit).not.toHaveBeenCalled();
  expect(screen.getByTestId('undo-card')).toBeTruthy();
  await act(() => undoOnNavigation('money'));
  expect(refund.commit).toHaveBeenCalledTimes(1);
});

it('the app leaving the foreground writes the delete', async () => {
  const listeners: Array<(state: AppStateStatus) => void> = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener);
    return {remove: jest.fn()};
  });
  await mount();
  const zepto = deleteOf('Zepto');
  await act(() => api.offer(zepto.offer));
  await act(() => listeners.forEach(listener => listener('background')));
  expect(zepto.commit).toHaveBeenCalledTimes(1);
});

it('a failed write brings the row back and says so', async () => {
  await mount();
  const failure = new Error('disk I/O error');
  const zepto = deleteOf('Zepto', {commit: () => Promise.reject(failure)});
  await act(() => api.offer(zepto.offer));
  await elapse(8000);
  expect(api.hidden.has('Zepto')).toBe(false);
  expect(zepto.onFailed).toHaveBeenCalledWith(failure);
});

it('a write already made (Paid) is reversed by Undo', async () => {
  await mount();
  const undo = jest.fn(() => Promise.resolve());
  await act(() =>
    api.offer({message: "Paid 'Rent'", undoLabel: "Undo paying 'Rent'", announce: '', undo, onFailed: jest.fn()}),
  );
  await fireEvent.press(screen.getByRole('button', {name: "Undo paying 'Rent'"}));
  expect(undo).toHaveBeenCalledTimes(1);
});

it('a written row shows again once the lists have read the table again', async () => {
  await mount();
  const zepto = deleteOf('Zepto');
  await act(() => api.offer(zepto.offer));
  await elapse(8000);
  expect(api.hidden.has('Zepto')).toBe(true);
  await elapse(5000);
  expect(api.hidden.has('Zepto')).toBe(false);
});

it('a failed Undo of a write already made is reported, not dropped', async () => {
  await mount();
  const failure = new Error('disk I/O error');
  const onFailed = jest.fn(() => Promise.resolve());
  await act(() =>
    api.offer({
      message: "Paid 'Rent'",
      undoLabel: "Undo paying 'Rent'",
      announce: '',
      undo: () => Promise.reject(failure),
      onFailed,
    }),
  );
  await fireEvent.press(screen.getByRole('button', {name: "Undo paying 'Rent'"}));
  await act(() => Promise.resolve());
  expect(onFailed).toHaveBeenCalledWith(failure);
});

it('outside the app host an offer does nothing and hides nothing', async () => {
  await render(<Probe />);
  const zepto = deleteOf('Zepto');
  await act(() => api.offer(zepto.offer));
  expect(api.hidden.size).toBe(0);
  expect(api.showing).toBe(false);
  expect(screen.queryByTestId('undo-card')).toBeNull();
});

it('a Paid strip with nothing to write simply goes at 8 s', async () => {
  await mount();
  const undo = jest.fn(() => Promise.resolve());
  await act(() =>
    api.offer({message: "Paid 'Rent'", undoLabel: "Undo paying 'Rent'", announce: '', undo, onFailed: jest.fn()}),
  );
  await elapse(8000);
  expect(screen.queryByTestId('undo-card')).toBeNull();
  expect(undo).not.toHaveBeenCalled();
});

it('a failed write whose report also fails still leaves a trace', async () => {
  await mount();
  const report = new Error('toast gone');
  const zepto = deleteOf('Zepto', {
    commit: () => Promise.reject(new Error('disk')),
    onFailed: () => Promise.reject(report),
  });
  await act(() => api.offer(zepto.offer));
  await elapse(8000);
  expect(api.hidden.has('Zepto')).toBe(false);
  expect(appendErrorLog).toHaveBeenCalledWith(report, false);
});

it('a failed Undo whose report also fails still leaves a trace', async () => {
  await mount();
  const report = new Error('toast gone');
  await act(() =>
    api.offer({
      message: "Paid 'Rent'",
      undoLabel: "Undo paying 'Rent'",
      announce: '',
      undo: () => Promise.reject(new Error('disk')),
      onFailed: () => Promise.reject(report),
    }),
  );
  await fireEvent.press(screen.getByRole('button', {name: "Undo paying 'Rent'"}));
  await act(() => Promise.resolve());
  expect(appendErrorLog).toHaveBeenCalledWith(report, false);
});

it('keeps the 8 s window and leaves a trace when the screen-reader query fails', async () => {
  const failure = new Error('no a11y service');
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockRejectedValue(failure);
  await mount();
  expect(appendErrorLog).toHaveBeenCalledWith(failure, false);
  const zepto = deleteOf('Zepto');
  await act(() => api.offer(zepto.offer));
  await elapse(8000);
  expect(zepto.commit).toHaveBeenCalledTimes(1);
});

it('gives a screen-reader user 20 s, not 8 s', async () => {
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
  await mount();
  const zepto = deleteOf('Zepto');
  await act(() => api.offer(zepto.offer));
  await elapse(8000);
  expect(zepto.commit).not.toHaveBeenCalled();
  await elapse(12_000);
  expect(zepto.commit).toHaveBeenCalledTimes(1);
});

/**
 * Lead follow-up to R5: before the navigator first said where the user is, the host did not know
 * the screen, so a state change on that same screen (a param set, a re-render of the state) read
 * as "moved on" and wrote the delete early. The first place it hears of is the one it shows on.
 */
it('a state change on the screen the delete was made on writes nothing, even before any move', async () => {
  await mount();
  const zepto = deleteOf('Zepto');
  await act(() => api.offer(zepto.offer));
  await act(() => undoOnNavigation('home', true)); // the same screen's state changed
  expect(zepto.commit).not.toHaveBeenCalled();
  await act(() => undoOnNavigation('reports', true));
  expect(zepto.commit).toHaveBeenCalledTimes(1);
});

/** Lead follow-up to R2: the strip clears the tab bar only where one is shown. */
it('sits above the tab bar on a tab screen, and on the safe area on a screen without one', async () => {
  await mount();
  const bottomOf = () => StyleSheet.flatten(screen.getByTestId('undo-card').props['style']).bottom;
  await act(() => undoOnNavigation('refund-screen', false));
  await act(() => api.offer(deleteOf('Refund', {leaving: true}).offer));
  expect(bottomOf()).toBe(undoBarBottom(0, Platform.OS === 'ios' ? 'ios' : 'android', false));
  await act(() => undoOnNavigation('home', true)); // goBack() lands on a tab
  expect(bottomOf()).toBe(undoBarBottom(0, Platform.OS === 'ios' ? 'ios' : 'android', true));
  expect(undoBarBottom(0, 'ios', true)).toBeGreaterThan(undoBarBottom(0, 'ios', false));
});
