/**
 * The Debts tab's rows (boards a-debts, a-free-debts): every person under
 * their heading (`debtors.type`), each heading with the two parts of its
 * subtotal, and the two parts of the whole (thesis S5). Read on focus and
 * after a write while focused. Real store and LokiJS database.
 */
import {act, waitFor} from '@testing-library/react-native';
import {store} from '../../../../../../src/store/store';
import {resetSession} from '../../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../../src/store/slices/userIdSlice';
import {createDebt} from '../../../../../../src/data/services/debtService';
import {useDebts} from '../../../../../../src/features/money/screens/DebtsScreen/useDebts';
import * as services from '../../../../../harness/services';
import {renderHookInApp} from '../../../../../harness/render';
import {setMockTranslations} from '../../../../../harness/mocks/reactI18next';

jest.mock('react-i18next', () => require('../../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../../harness/mocks/focusEffect'),
}));

let userId = '';
let riya = '';

beforeAll(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  riya = await services.createDebtor('Riya', userId, 'user', 'Person', '#222222');
  const card = await services.createDebtor('Old card', userId, 'credit-card', 'Credit Card', '#111111');
  await createDebt(userId, 700, 'lent', riya, '2026-11-08T10:00:00', 'Lend');
  await createDebt(userId, 2000, 'spent', card, '2026-11-09T10:00:00', 'Borrow');
  await store.dispatch(fetchUserData());
  setMockTranslations({
    'debtsTab.lastEntry': 'Last entry',
    'debtsTab.rowOwesYou': 'Owes you · {{line}}',
    'debtsTab.rowYouOwe': 'You owe · {{line}}',
  });
});
afterAll(() => setMockTranslations({}));

const UNIT = 10_000;

it('lists people under their headings with what stands between you, parts per heading, and follows a write', async () => {
  const view = await renderHookInApp(() => useDebts());
  await waitFor(() => expect(view.result.current.headings).toHaveLength(2));
  // A heading is the person's type as stored, shown through its display name.
  const headingOf = (label: string) => view.result.current.headings.find(heading => heading.label === label);
  const people = headingOf('defaultDebtAccounts.person');
  const cards = headingOf('defaultDebtAccounts.creditCard');
  // Riya borrowed 700: she owes you, above zero. 2,000 was spent on the tally: you owe it, below zero.
  // The line says which way it is owed, not only the colour (audit 2026-11-29 low).
  expect(people?.rows.map(row => [row.name, row.balance, row.subtitle])).toEqual([
    ['Riya', 700, 'Owes you · Last entry'],
  ]);
  expect(cards?.rows.map(row => [row.name, row.balance, row.subtitle])).toEqual([
    ['Old card', -2000, 'You owe · Last entry'],
  ]);
  expect([people?.above, people?.below, cards?.above, cards?.below]).toEqual([700 * UNIT, 0, 0, -2000 * UNIT]);
  expect([view.result.current.above, view.result.current.below]).toEqual([700 * UNIT, -2000 * UNIT]);
  expect(people?.debtorIds).toEqual([riya]);
  expect(view.result.current.empty).toBe(false);
  expect(view.result.current.pro).toBe(false);

  await act(() => createDebt(userId, 300, 'more', riya, '2026-11-10T10:00:00', 'Lend'));
  await waitFor(() => expect(view.result.current.above).toBe(1000 * UNIT));
  await view.unmount();
});
