/**
 * A-22 (device pass 2026-12-13, Android 2 of 2): the phone's time zone moved
 * while zero was in the background (30 Nov 23:31 New York to 1 Dec 12:31
 * Singapore). Back in the foreground, Home still called 30 Nov "Today" and
 * November the current month, while a fresh Add form already said 1 Dec.
 *
 * Why: Hermes caches the local-time offset (lib/VM/JSLib/DateCache.cpp,
 * LocalTimeOffsetCache). A read of a time inside a cached interval, such as
 * "now", is answered from the cache and never asks the OS, so it keeps the
 * zone the app started in. Only a cache miss asks the OS (localtime_r), which
 * notices the new zone, and the read AFTER that one resets the cache. React
 * Native 0.88 never calls the runtime's resetTimezoneCache().
 *
 * The engine is modelled here, since Node has no such cache: every local-time
 * read gives the old zone until a read far from any cached time (19 days or
 * more from now, Hermes's kDSTDeltaMs) has been made.
 */
import React from 'react';
import {Text} from 'react-native';
import {AppState, type AppStateStatus} from 'react-native';
import {act, render, screen} from '@testing-library/react-native';
import {forgetDisplayDateFormatters} from '../../../../src/platform/dateFormat';
import {useToday} from '../../../../src/ui/hooks/useFreshWhileFocused';

const DAY_MS = 24 * 60 * 60 * 1000;
const engine = {zoneMoved: false, noticed: false};

jest.mock('../../../../src/domain/dates', () => {
  const actual = jest.requireActual('../../../../src/domain/dates');
  return {
    ...actual,
    // The day in the zone the engine believes it is in.
    todayIsoDay: () => (engine.zoneMoved && !engine.noticed ? '2026-11-30' : actual.todayIsoDay()),
  };
});

// W8 Android: the row dates kept the old zone too; their cached Intl formatters must go on the same signal.
jest.mock('../../../../src/platform/dateFormat', () => ({
  ...jest.requireActual('../../../../src/platform/dateFormat'),
  forgetDisplayDateFormatters: jest.fn(),
}));

const Today = () => <Text>{useToday()}</Text>;

let foreground: Array<(state: AppStateStatus) => void> = [];
beforeEach(() => {
  jest.useFakeTimers();
  foreground = [];
  engine.zoneMoved = false;
  engine.noticed = false;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    foreground.push(listener);
    return {remove: jest.fn()};
  });
  const realOffset = Date.prototype.getTimezoneOffset;
  jest.spyOn(Date.prototype, 'getTimezoneOffset').mockImplementation(function (this: Date) {
    // A cache miss: the engine asks the OS and notices the zone it is really in.
    if (Math.abs(this.getTime() - Date.now()) >= 19 * DAY_MS) {
      engine.noticed = true;
    }
    return realOffset.call(this);
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('a return to the foreground after the zone moved past midnight shows the new day', async () => {
  // In the background, the phone's zone moves 13 hours ahead: it is 1 Dec there.
  jest.setSystemTime(new Date(2026, 11, 1, 12, 31, 0));
  engine.zoneMoved = true;
  await render(<Today />);
  expect(screen.getByText('2026-11-30')).toBeTruthy();
  await act(async () => foreground.forEach(listener => listener('active')));
  expect(screen.getByText('2026-12-01')).toBeTruthy();
});

it('a return on the same day and zone changes nothing', async () => {
  jest.setSystemTime(new Date(2026, 11, 1, 9, 0, 0));
  await render(<Today />);
  await act(async () => foreground.forEach(listener => listener('active')));
  expect(screen.getByText('2026-12-01')).toBeTruthy();
});

it('drops the cached date formatters on a return to the foreground and at midnight', async () => {
  jest.setSystemTime(new Date(2026, 11, 1, 23, 59, 0));
  await render(<Today />);
  jest.mocked(forgetDisplayDateFormatters).mockClear();
  await act(async () => foreground.forEach(listener => listener('active')));
  expect(forgetDisplayDateFormatters).toHaveBeenCalledTimes(1);
  await act(async () => {
    jest.advanceTimersByTime(2 * 60 * 1000);
  });
  expect(forgetDisplayDateFormatters).toHaveBeenCalledTimes(2);
  expect(screen.getByText('2026-12-02')).toBeTruthy();
});
