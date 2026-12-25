/**
 * A day, opened from Reports' calendar (canvas 2026-11-21, board a-day): its
 * Total Spent, its rows and, with Pro, the sentence that its moves are not
 * listed (a move is not spending). Real LokiJS database.
 */
import React from 'react';
import {act, screen, within} from '@testing-library/react-native';
import {EverydayTransactionScreen} from '../../../../../src/features/spending/screens/EverydayTransactionScreen';
import {createTransfer} from '../../../../../src/data/services/transferService';
import {createRefund} from '../../../../../src/data/services/refundService';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp, themeColors} from '../../../../harness/render';
import {formatDisplayDate} from '../../../../../src/platform/dateFormat';

let mockParams: Record<string, unknown> = {};
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
// The real icons, with the names drawn kept (F94).
const mockIconNames: string[] = [];
jest.mock('../../../../../src/ui/atoms/Icons', () => {
  const actual = jest.requireActual<typeof import('../../../../../src/ui/atoms/Icons')>(
    '../../../../../src/ui/atoms/Icons',
  );
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    Icon: (props: React.ComponentProps<typeof actual.Icon>) => {
      mockIconNames.push(String(props.name));
      return ReactActual.createElement(actual.Icon, props);
    },
  };
});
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
    await act(async () => setEntitlement({state: 'subscribed'}));
    mockParams = {isDate: '2026-11-05'};
    await renderInApp(<EverydayTransactionScreen />);
    await settle();
    expect(await screen.findByText('Chips')).toBeTruthy();
    // P4-H15 (design audit 2026-12): "Spent" over the day's figure, where it said "Total spent".
    expect(screen.getByLabelText(/^reports\.spent, /)).toBeTruthy();
    expect(screen.queryByText('transaction.totalSpent')).toBeNull();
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

// F53 (manual 2026-12, EVD-003): a day whose only row is a refund read "₹80 back" in the ink of spending.
it('shows a refund-only day as a green amount back, not as spent', async () => {
  const colors = await themeColors();
  mockParams = {isDate: '2026-11-06'};
  await renderInApp(<EverydayTransactionScreen />);
  await settle();
  await screen.findByTestId('day-summary');
  const figure = within(screen.getByTestId('day-summary')).getByText('refund.back');
  expect(figure).toHaveStyle({color: colors.positive});
});

// F59 (manual 2026-12, EVD-004; ruling C17): an empty day said "No transactions on 3rd Dec 26".
it('writes the empty day in the locale date style used by the title', async () => {
  setMockTranslations({'transaction.noTransactionsOnDate': 'No entries on {{date}}'});
  try {
    mockParams = {isDate: '2026-11-03'};
    mockIconNames.length = 0;
    await renderInApp(<EverydayTransactionScreen />);
    await settle();
    expect(await screen.findByText(`No entries on ${formatDisplayDate('2026-11-03', 'dateLong')}`)).toBeTruthy();
    // F94: the empty day's icon is the notebook, not 'receipt', whose glyph carries a '$'.
    expect(mockIconNames).toContain('notebook');
    expect(mockIconNames).not.toContain('receipt');
  } finally {
    setMockTranslations({
      'reports.dayMovesNotListed':
        '{{count}} moves between your own accounts on this day are not listed: a move is not spending. They are on each account.',
      'reports.rangeLabel': '{{from}} – {{to}}',
    });
  }
});

// I-400 (R6, ruling A6): after deleting a day's only refund the list said "No entries" while the figure still
// read "₹100 back" until the undo strip closed. A delete waiting out its undo window leaves the figure at once.
it('leaves a delete waiting out its undo window out of the day figure at once', async () => {
  const {useUndo} = jest.requireActual<typeof import('../../../../../src/ui/context/UndoContext')>(
    '../../../../../src/ui/context/UndoContext',
  );
  const shirt = await services.createExpense(seed.userId, 'Shirt', 400, '', seed.snacks, '2026-11-01T10:00:00');
  const refund = await createRefund(shirt, {amount: 100, date: '2026-11-02T10:00:00', note: ''});
  let offer: ReturnType<typeof useUndo>['offer'] = () => undefined;
  const Grab = () => {
    offer = useUndo().offer;
    return null;
  };
  mockParams = {isDate: '2026-11-02'};
  await renderInApp(
    <>
      <Grab />
      <EverydayTransactionScreen />
    </>,
  );
  await settle();
  expect(within(await screen.findByTestId('day-summary')).getByText('refund.back')).toBeTruthy();
  await act(async () =>
    offer({
      message: '',
      undoLabel: '',
      announce: '',
      hides: refund,
      commit: () => new Promise<void>(() => undefined), // never written while the test looks
      onFailed: async () => undefined,
    }),
  );
  expect(within(screen.getByTestId('day-summary')).queryByText('refund.back')).toBeNull();
});
