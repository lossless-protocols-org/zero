import {createAsyncThunk} from '@reduxjs/toolkit';
import type {RootState} from './rootReducer';
import type {AppDispatch} from './store';
import {bootstrapSession} from './bootstrapSession';
import {selectUserId} from './slices/userIdSlice';
import {followToday, selectMonthIndex, selectYear} from './slices/monthSelectionSlice';
import {fetchExpensesByMonth} from './slices/expenseDataSlice';
import {fetchBudgetsByMonth} from './slices/budgetDataSlice';
import {fetchIncomesByMonth} from './slices/incomeDataSlice';
import {toYearMonth} from '../domain/dates';
import {observeTables, type WatchedTable} from '../data/services/tableChanges';

/** What a month's figures are read from: rows, refunds, money in, budgets, and the category names joined onto rows. */
export const MONTH_TABLES: readonly WatchedTable[] = ['expenses', 'refunds', 'incomes', 'budgets', 'categories'];

/** The month a cold start loaded for Home, until Home's first focus takes it. */
let loadedAtStart: string | null = null;
/** Watches the month's tables from the start's read until Home takes it: a write in between spoils it. */
let spoiledBy: {unsubscribe: () => void} | null = null;

const forgetLoadedAtStart = (): void => {
  loadedAtStart = null;
  spoiledBy?.unsubscribe();
  spoiledBy = null;
};

/**
 * Keeps the start's read only while nothing has written to the month since
 * (F109a): the recurring producers run once the app is ready and can write a
 * rule's entries before Home first focuses (the navigator waits for the
 * opening link). Home would skip its read, and its watch, subscribed after
 * the write, would never hear of it.
 */
const watchForWrites = (): void => {
  let first = true; // the watch emits once on subscribe: no write yet
  spoiledBy = observeTables(MONTH_TABLES).subscribe(() => {
    if (first) {
      first = false;
      return;
    }
    forgetLoadedAtStart();
  });
};

/**
 * A cold start's reads, done before the first screen mounts (audit 2026-11-08
 * §8.2): the session (bootstrapSession), then the selected month's expenses,
 * budgets and money in, which is what Home draws first.
 *
 * Home used to mount empty, then load the user, re-render, then (its focus
 * effect waits for a user) load the month and re-render again: three commits
 * and four task hops between the database opening and the first rows. With
 * JSI each read is synchronous, so running them before the first frame costs
 * the same time and draws Home once, with its rows. App keeps the launch
 * screen up meanwhile.
 */
export const startSession = createAsyncThunk<void, void, {state: RootState; dispatch: AppDispatch}>(
  'session/start',
  async (_, {dispatch, getState}) => {
    forgetLoadedAtStart(); // a second start never keeps the first one's month or its watch
    await dispatch(bootstrapSession());
    if (!selectUserId(getState())) {
      return; // no user: bootstrapSession has surfaced why, and Home has nothing to load
    }
    // The store began on the calendar month, before the user's month start day was known
    // (bootstrapSession has just read it): move to the month today is really in (P11).
    dispatch(followToday());
    const state = getState();
    const yearMonth = toYearMonth(selectYear(state), selectMonthIndex(state));
    await Promise.all([
      dispatch(fetchExpensesByMonth(yearMonth)),
      dispatch(fetchBudgetsByMonth(yearMonth)),
      dispatch(fetchIncomesByMonth(yearMonth)),
    ]);
    loadedAtStart = yearMonth;
    watchForWrites();
  },
);

/**
 * True once, for the month startSession loaded: the first focus of the
 * screen that shows it skips its refetch, which would read the same rows a
 * few milliseconds later. Any other month, every later call, and any call
 * after a write to the month's tables since that read (F109a), is false.
 */
export const takeMonthLoadedAtStart = (yearMonth: string): boolean => {
  const hit = loadedAtStart === yearMonth;
  forgetLoadedAtStart();
  return hit;
};
