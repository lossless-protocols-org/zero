/**
 * Deleting one debt row (D6, D-M): it always asks first (a debt has no undo
 * window). A settlement's question says it is not edited, only deleted, with
 * its amount; any other row asks what a debt always asked; no keeps the row.
 * Real English, store, services and LokiJS database; dialogs recorded.
 */
import {act} from '@testing-library/react-native';
import i18next from 'i18next';
import en from '../../../../src/i18n/locales/en.json';
import {store} from '../../../../src/store/store';
import {resetSession} from '../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../src/store/slices/currencyDataSlice';
import {getDebtById} from '../../../../src/data/services/debtService';
import {useDebtDelete} from '../../../../src/ui/hooks/useDebtDelete';
import {answerNextDialog, dialogsShown, resetDialogs} from '../../../harness/mocks/dialogs';
import * as services from '../../../harness/services';
import {renderHookInApp} from '../../../harness/render';

const mockI18n = i18next.createInstance();
jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: mockI18n.t.bind(mockI18n), i18n: mockI18n}),
  initReactI18next: {type: '3rdParty', init: () => undefined},
}));
jest.mock('../../../../src/ui/context/DialogContext', () =>
  require('../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `₹${n}`}));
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
  resetDialogs();
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Asha', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  friend = await services.createDebtor('Anindita', userId, 'user', 'Friends', '#222222');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
});

const WHEN = '2026-11-21T10:00:00';

it('a settlement asks with its own words and amount, then deletes it', async () => {
  const paid = await services.createDebt(userId, 400, 'Settled up', friend, WHEN, 'Borrow');
  const {result} = await renderHookInApp(() => useDebtDelete());
  let gone = false;
  await act(async () => {
    gone = await result.current({id: paid, amount: -400, settlement: true});
  });
  expect(dialogsShown().map(d => [d.message, d.okLabel])).toEqual([
    [
      'A settlement is not edited. Delete this settlement of ₹400? The balance goes back to what it was before it.',
      'Delete settlement',
    ],
  ]);
  expect(gone).toBe(true);
  expect(await getDebtById(paid)).toBeNull();
});

it('any other row asks what a debt always asked; no keeps it', async () => {
  const lent = await services.createDebt(userId, 900, 'Cab', friend, WHEN, 'Lend');
  const {result} = await renderHookInApp(() => useDebtDelete());
  answerNextDialog(false);
  let gone = true;
  await act(async () => {
    gone = await result.current({id: lent, amount: 900, settlement: false});
  });
  expect(dialogsShown().map(d => d.okLabel)).toEqual(['Delete']);
  expect(gone).toBe(false);
  expect((await getDebtById(lent))?.amount).toBe(900);
});
