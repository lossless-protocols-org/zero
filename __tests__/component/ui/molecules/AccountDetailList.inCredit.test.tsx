/**
 * N-79: a card paid past zero before the month began read "You owed on
 * 30 Nov  −₹500": a sentence about owing, with a minus. As the table's last
 * line already does ("Owes you now"), the first says which way and shows
 * the amount without a sign.
 */
import React from 'react';
import {screen, within} from '@testing-library/react-native';
import {AccountDetailList} from '../../../../src/ui/molecules/AccountDetailList';
import type {AccountView, ShownEntry} from '../../../../src/ui/hooks/usePersonDetail';
import {setMockTranslations} from '../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
// The swipe needs the gesture runtime; a row is its content here.
jest.mock('../../../../src/ui/atoms/SwipeableRow', () => ({
  SwipeableRow: ({children}: {children: React.ReactNode}) => children,
}));

const spend: ShownEntry = {
  entry: {kind: 'expense', id: 'e1', date: '2026-12-03', amount: 200, label: 'Food', note: ''},
  effect: -200,
};

/** A card: its balance is what it holds, so above zero it is in credit and below zero it is owed on. */
const card = (start: number): AccountView => ({
  name: 'Amex',
  type: 'card',
  side: 'owed',
  priced: false,
  active: true,
  balance: start - 200,
  lastCount: null,
  entriesSinceCount: false,
  period: {
    start,
    end: start - 200,
    opening: 0,
    received: 0,
    spent: 200,
    moves: 0,
    revaluations: 0,
    adjustments: 0,
    grossAdjustments: 0,
  },
  after: '2026-11-30',
  entries: [spend],
  older: null,
});

const show = (view: AccountView) =>
  renderInApp(
    <AccountDetailList
      view={view}
      head={null}
      canShowOlder
      showOlder={jest.fn()}
      onOpen={jest.fn()}
      onDeleteOf={() => undefined}
    />,
  );

beforeEach(() =>
  setMockTranslations({'accounts.youOwedOn': 'You owed on {{date}}', 'accounts.owedYouOn': 'Owed you on {{date}}'}),
);
afterEach(() => setMockTranslations({}));

it('N-79 a card in credit when the month began says it owed you, with no minus', async () => {
  await show(card(500));
  const table = screen.getByTestId('account-period');
  expect(within(table).getByText(/^Owed you on /)).toBeTruthy();
  expect(within(table).queryByText(/^You owed on /)).toBeNull();
  expect(within(table).getByText(/^[^−-]*500$/)).toBeTruthy();
});

it('N-79 a card owed on when the month began still says "You owed on"', async () => {
  await show(card(-1500));
  const table = screen.getByTestId('account-period');
  expect(within(table).getByText(/^You owed on /)).toBeTruthy();
  expect(within(table).getByText(/^[^−-]*1,500$/)).toBeTruthy();
});
