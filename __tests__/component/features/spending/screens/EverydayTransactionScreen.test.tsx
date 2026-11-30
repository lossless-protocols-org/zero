/**
 * A day, opened from Reports' calendar (canvas 2026-11-21, board a-day): its
 * Total Spent, its rows and, with Pro, the sentence that its moves are not
 * listed (a move is not spending). Real LokiJS database.
 */
import React from 'react';
import {act, screen} from '@testing-library/react-native';
import {EverydayTransactionScreen} from '../../../../../src/features/spending/screens/EverydayTransactionScreen';
import {createTransfer} from '../../../../../src/data/services/transferService';
import {createRefund} from '../../../../../src/data/services/refundService';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';

let mockParams: Record<string, unknown> = {};
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: mockParams}),
}));
// The swipe gesture is not under test: a row is its content (the gesture's mock timers outlive a test).
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => ({
  SwipeableRow: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('../../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `₹${n}`}));

let seed: AccountsSeed;
beforeAll(() =>
  setMockTranslations({
    // The mock has no plurals: the sentence for two.
    'reports.dayMovesNotListed':
      '{{count}} moves between your own accounts on this day are not listed: a move is not spending. They are on each account.',
    'reports.rangeLabel': '{{from}} – {{to}}',
  }),
);
afterAll(() => setMockTranslations({}));
beforeEach(async () => {
  seed = await seedAccounts();
  await services.createExpense(seed.userId, 'Chips', 120, '', seed.snacks, '2026-11-05T10:00:00');
  const crisps = await services.createExpense(seed.userId, 'Crisps', 80, '', seed.snacks, '2026-10-20T10:00:00');
  // October's 80 comes back in November.
  await createRefund(crisps, {amount: 80, date: '2026-11-06T10:00:00', note: ''});
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.cash,
    amount: 500,
    date: '2026-11-05',
    note: '',
  });
  await createTransfer(seed.userId, {
    fromAccountId: seed.cash,
    toAccountId: seed.bank,
    amount: 100,
    date: '2026-11-05',
    note: '',
  });
});
afterEach(async () => {
  await act(async () => resetEntitlement());
});

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

describe('a day', () => {
  it('with Pro: its Total Spent, its rows, and how many moves of that day are not listed', async () => {
    await act(async () => setEntitlement({state: 'lifetime'}));
    mockParams = {isDate: '2026-11-05'};
    await renderInApp(<EverydayTransactionScreen />);
    await settle();
    expect(await screen.findByText('Chips')).toBeTruthy();
    expect(screen.getByText('transaction.totalSpent')).toBeTruthy();
    expect(
      await screen.findByText(
        '2 moves between your own accounts on this day are not listed: a move is not spending. They are on each account.',
      ),
    ).toBeTruthy();
  });

  it('without Pro: no word about moves (the free app has no accounts)', async () => {
    mockParams = {isDate: '2026-11-05'};
    await renderInApp(<EverydayTransactionScreen />);
    await settle();
    expect(await screen.findByText('Chips')).toBeTruthy();
    expect(screen.queryByText(/moves? between your own accounts/)).toBeNull();
  });
});
