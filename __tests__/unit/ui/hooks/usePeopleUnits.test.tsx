/**
 * Each person's balance today in units, for Money's Held/Owed bar and Net
 * worth's Owed (P5-J2, NEW-17): read on focus from the debts and debtors,
 * above zero they owe you. Real store, services and LokiJS database.
 */
import {waitFor} from '@testing-library/react-native';
import i18next from 'i18next';
import en from '../../../../src/i18n/locales/en.json';
import {store} from '../../../../src/store/store';
import {resetSession} from '../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../src/store/slices/currencyDataSlice';
import {toMoneyUnits} from '../../../../src/domain/money';
import {usePeopleUnits} from '../../../../src/ui/hooks/usePeopleUnits';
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

it('one figure per person, in units: lent less borrowed, a settled person at zero', async () => {
  const mona = await services.createDebtor('Mona', userId, 'user', 'Friends', '#222222');
  await services.createDebt(userId, 900, 'Cab', friend, '2026-11-21T10:00:00', 'Lend');
  await services.createDebt(userId, 300, 'Tea', friend, '2026-11-22T10:00:00', 'Borrow');
  const {result} = await renderHookInApp(() => usePeopleUnits());
  await waitFor(() => expect([...result.current].sort((a, b) => a - b)).toEqual([0, toMoneyUnits(600)]));
  expect(mona).toBeTruthy();
});
