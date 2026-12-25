/**
 * E-002 (run 2026-12-25, emulator): after restoring a backup whose `currencies` list is empty the
 * user has no currency row, and Settings > Currency > Save did nothing: the save returned early
 * for want of a row to update. Saving now makes the row when there is none, the accounts take its
 * code, and a restart reads it back. Real LokiJS, real store.
 */
import {act} from '@testing-library/react-native';
import {useSettingsPreferences} from '../../../../../src/features/settings/hooks/useSettingsPreferences';
import {database} from '../../../../../src/data/database/database';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {
  fetchCurrency,
  selectCurrencyCode,
  selectCurrencySymbol,
} from '../../../../../src/store/slices/currencyDataSlice';
import type {Account} from '../../../../../src/data/database/models/Account';
import {renderHookInApp} from '../../../../harness/render';
import * as services from '../../../../harness/services';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

const USD = {code: 'USD', name: 'US Dollar', symbol: '$'};
const EUR = {code: 'EUR', name: 'Euro', symbol: '€'};

let userId = '';
const currencyRows = () => database.get('currencies').query().fetchCount();
const save = async (currency: typeof USD) => {
  const {result} = await renderHookInApp(() => useSettingsPreferences());
  await act(() => result.current.currency.update(currency));
};

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await store.dispatch(fetchUserData());
  // As after the restore: the user and the default account, no currency row.
  await store.dispatch(fetchCurrency());
});

it('saves a currency when the user has no currency row: the row is made and the accounts take its code', async () => {
  expect(await currencyRows()).toBe(0);
  await save(USD);

  expect(await services.getCurrencyByUserId(userId)).toMatchObject({...USD, userId});
  expect(selectCurrencyCode(store.getState())).toBe('USD');
  expect(selectCurrencySymbol(store.getState())).toBe('$');
  const accounts = await database.get<Account>('accounts').query().fetch();
  expect(accounts.map(account => account.currency)).toEqual(['USD']);
});

it('is still there after a restart, and a second save changes that one row', async () => {
  await save(USD);
  store.dispatch(resetSession());
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  expect(selectCurrencySymbol(store.getState())).toBe('$');

  await save(EUR);
  expect(await currencyRows()).toBe(1);
  expect(await services.getCurrencyByUserId(userId)).toMatchObject(EUR);
});

it('makes no second row when the store has not read the row that is there', async () => {
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  // The store still holds no currency id (its read failed, or has not run).
  await save(USD);
  expect(await currencyRows()).toBe(1);
  expect(await services.getCurrencyByUserId(userId)).toMatchObject(USD);
});
