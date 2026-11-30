/**
 * A category's rows, opened from Reports (canvas 2026-11-21, board
 * a-catdetail): for a month or for Reports' custom range, with its total as
 * it is (thesis §19 G16). Real LokiJS database.
 */
import React from 'react';
import {act, screen, waitFor} from '@testing-library/react-native';
import {CategoryTransactionScreen} from '../../../../../src/features/spending/screens/CategoryTransactionScreen';
import {createTransfer} from '../../../../../src/data/services/transferService';
import {createRefund} from '../../../../../src/data/services/refundService';
import {resetEntitlement} from '../../../../harness/mocks/entitlement';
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

describe('a category', () => {
  it('for a month: its total as it is, below zero when refunds outweigh its spending', async () => {
    mockParams = {categoryId: seed.snacks, yearMonth: '2026-11'};
    await renderInApp(<CategoryTransactionScreen />);
    await settle();
    // November: 120 spent, 80 came back: 40.
    await waitFor(() => expect(screen.getByText('₹40')).toBeTruthy());
  });

  it('for a custom range: the rows of those days only, headed by the two days', async () => {
    mockParams = {categoryId: seed.snacks, range: {from: '2026-11-06', to: '2026-11-30'}};
    await renderInApp(<CategoryTransactionScreen />);
    await settle();
    // Only the refund falls in these days: the category's total is below zero, shown with its sign.
    await waitFor(() => expect(screen.getByText('−₹80')).toBeTruthy());
    expect(screen.getByText(/2026 – .*2026/)).toBeTruthy();
    expect(screen.queryByText('Chips')).toBeNull();
  });
});
