/**
 * One person read as an owed-side account, for the one person screen in
 * Free and Pro (D7): the balance today, the month so far and every row, with
 * no Pro check; a person who is gone reads as missing. Real store, services
 * and LokiJS database.
 */
import {waitFor} from '@testing-library/react-native';
import i18next from 'i18next';
import en from '../../../../src/i18n/locales/en.json';
import {store} from '../../../../src/store/store';
import {resetSession} from '../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../src/store/slices/currencyDataSlice';
import {readPersonView, shownOf, usePersonDetail} from '../../../../src/ui/hooks/usePersonDetail';
import {formatDate} from '../../../../src/domain/dates';
import type {IsoDay} from '../../../../src/domain/types';
import * as services from '../../../harness/services';
import {renderHookInApp} from '../../../harness/render';

const mockI18n = i18next.createInstance();
jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: mockI18n.t.bind(mockI18n), i18n: mockI18n}),
  initReactI18next: {type: '3rdParty', init: () => undefined},
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../harness/mocks/focusEffect'),
}));

let userId = '';
let friend = '';
beforeAll(async () => {
  await mockI18n.init({lng: 'en', resources: {en: {translation: en}}, interpolation: {escapeValue: false}});
});
beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Asha', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  friend = await services.createDebtor('Anindita', userId, 'user', 'Friends', '#222222');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
});

const today = formatDate(undefined) as IsoDay; // formatDate's default shape is YYYY-MM-DD

it('reads the person with no Pro: what they owe today and every row this month', async () => {
  await services.createDebt(userId, 2000, 'Trip', friend, `${today}T09:00:00`, 'Lend');
  await services.createDebt(userId, 500, '', friend, `${today}T10:00:00`, 'Borrow');
  const {result} = await renderHookInApp(() => usePersonDetail(friend));
  await waitFor(() => expect(result.current.view?.balance).toBe(1500));
  expect(result.current.view?.name).toBe('Anindita');
  expect(result.current.view?.type).toBeNull();
  expect(result.current.view?.entries.map(row => row.effect).sort((a, b) => a - b)).toEqual([-500, 2000]);
  expect(result.current.missing).toBe(false);
});

it('a person who is gone reads as missing', async () => {
  expect(await readPersonView(userId, 'gone', today, '2026-11-30', false)).toBeNull();
  const {result} = await renderHookInApp(() => usePersonDetail('gone'));
  await waitFor(() => expect(result.current.missing).toBe(true));
});

it('a count shows its gap; any other row what it did', () => {
  const row = {kind: 'lent', id: 'a', date: today, amount: 300, label: '', note: ''} as const;
  const count = {kind: 'checkpoint', id: 'c', date: today, amount: 1000, label: '', note: ''} as const;
  const shown = shownOf([row, count], [{id: 'c', date: today, balance: 1000, gap: -50, kind: 'adjustment'}]);
  expect(shown.map(s => s.effect)).toEqual([300, -50]);
});

// F129 (A-069): "Earlier entries" led only to "Nothing before December"; with nothing earlier it is said at once.
it('offers no Earlier entries when nothing is dated before the period', async () => {
  await services.createDebt(userId, 2000, 'Trip', friend, `${today}T09:00:00`, 'Lend');
  const {result} = await renderHookInApp(() => usePersonDetail(friend));
  await waitFor(() => expect(result.current.view?.balance).toBe(2000));
  // Nothing earlier: the older rows are known empty (the list says so), not waiting to be asked for.
  expect(result.current.view?.older).toEqual([]);
});

it('keeps Earlier entries behind the ask while something is dated before the period', async () => {
  await services.createDebt(userId, 700, 'Old', friend, '2020-01-05T09:00:00', 'Lend');
  await services.createDebt(userId, 2000, 'Trip', friend, `${today}T09:00:00`, 'Lend');
  const {result} = await renderHookInApp(() => usePersonDetail(friend));
  await waitFor(() => expect(result.current.view?.balance).toBe(2700));
  expect(result.current.view?.entries.map(row => row.effect)).toEqual([2000]);
  expect(result.current.view?.older).toBeNull();
  expect(result.current.canShowOlder).toBe(true);
  result.current.showOlder();
  await waitFor(() => expect(result.current.view?.older?.map(row => row.effect)).toEqual([700]));
});
