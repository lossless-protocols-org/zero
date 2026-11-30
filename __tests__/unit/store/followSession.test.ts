/**
 * The session's categories and currency follow the database, whoever writes
 * them (audit 2026-11-08, Appendix A): no form refetches them, and Settings
 * no longer patches the currency into the store by hand. Real store and
 * LokiJS database.
 */
import {configureStore} from '@reduxjs/toolkit';
import {rootReducer} from '../../../src/store/rootReducer';
import {thunkRejectionMiddleware} from '../../../src/store/thunkRejectionMiddleware';
import {followSession} from '../../../src/store/followSession';
import {fetchUserData, NO_USER_ROW} from '../../../src/store/slices/userIdSlice';
import {deleteAllData} from '../../../src/data/services/deleteService';
import {isOnboardedPreference} from '../../../src/platform/onboarding';
import {fetchCurrency, selectCurrencyCode} from '../../../src/store/slices/currencyDataSlice';
import {fetchCategories, selectActiveCategories} from '../../../src/store/slices/categoryDataSlice';
import {database} from '../../../src/data/database/database';
import * as services from '../../harness/services';

beforeEach(async () => {
  jest.useFakeTimers({advanceTimers: true});
  await database.write(async () => {
    await database.unsafeResetDatabase();
  });
});
afterEach(() => jest.useRealTimers());

const settle = async () => {
  jest.advanceTimersByTime(1);
  await jest.runOnlyPendingTimersAsync();
};

const startSession = async () => {
  const userId = await services.createUser('Asha', '');
  const currencyId = await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  // The app's rejection middleware: it is what records a failed read for the data-error dialog.
  const store = configureStore({
    reducer: rootReducer,
    middleware: getDefaultMiddleware => getDefaultMiddleware().concat(thunkRejectionMiddleware),
  });
  store.dispatch(fetchUserData.fulfilled({userId, userName: 'Asha', userEmail: ''}, 'r'));
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
  return {store, userId, currencyId};
};

it('a category written anywhere shows in the store', async () => {
  const {store, userId} = await startSession();
  const stop = followSession(store.dispatch);
  await services.createCategory('Fuel', userId, null, null, 'expense');
  await settle();
  expect(selectActiveCategories(store.getState()).map(c => c.name)).toContain('Fuel');
  stop();
});

it('a currency change shows in the store', async () => {
  const {store, currencyId} = await startSession();
  const stop = followSession(store.dispatch);
  await services.updateCurrencyById(currencyId, {code: 'USD', symbol: '$', name: 'US Dollar'});
  await settle();
  expect(selectCurrencyCode(store.getState())).toBe('USD');
  stop();
});

it('after stop, writes are not followed', async () => {
  const {store, userId} = await startSession();
  followSession(store.dispatch)();
  await services.createCategory('Fuel', userId, null, null, 'expense');
  await settle();
  expect(selectActiveCategories(store.getState()).map(c => c.name)).not.toContain('Fuel');
});

describe('SET-1 Delete all data ends the session before a queued read can run', () => {
  const noUserRowReported = (store: Awaited<ReturnType<typeof startSession>>['store']) =>
    Object.values(store.getState().dataError.byThunk).includes(NO_USER_ROW);

  afterEach(() => isOnboardedPreference.set(false));

  it('the wipe queues a read of the users table that would find no user', async () => {
    isOnboardedPreference.set(true);
    const {store} = await startSession();
    const stop = followSession(store.dispatch);
    await deleteAllData();
    await settle();
    expect(noUserRowReported(store)).toBe(true);
    stop();
  });

  it('clearing the onboarded flag right after the wipe stops that read', async () => {
    isOnboardedPreference.set(true);
    const {store} = await startSession();
    const stop = followSession(store.dispatch);
    await deleteAllData();
    isOnboardedPreference.set(false);
    await settle();
    expect(noUserRowReported(store)).toBe(false);
    stop(); // App's effect cleanup still calls it: a second stop is harmless
  });
});
