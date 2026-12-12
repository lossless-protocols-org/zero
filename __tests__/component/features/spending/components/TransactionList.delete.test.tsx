/**
 * Swipe-delete on a spending list (design audit 2026-12, R1, R2; owner ruling
 * D-N): no confirm, the row leaves at once, and the app's one undo strip names
 * it ("Deleted 'Zepto' ₹223") for 8 s. Undo brings it back; the window
 * closing writes the delete. An expense written with a let-go settlement
 * (NEW-1, D-M) deletes its settlement row too, so it asks first, naming that
 * row, and is not deferred. Real LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {TransactionList} from '../../../../../src/features/spending/components/TransactionList';
import type {ExpenseWithCategory} from '../../../../../src/domain/types';
import {getExpenseById} from '../../../../../src/data/services/expenseService';
import {getLinkedEntry} from '../../../../../src/data/services/settlementPair';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
// The gesture is not under test: a row is its content and a Delete button, as a screen reader has it.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {Pressable, Text, View} = require('react-native');
  return {
    SwipeableRow: (props: {children: React.ReactNode; onDelete?: () => void}) => (
      <View>
        {props.children}
        <Pressable accessibilityRole="button" onPress={props.onDelete}>
          <Text>swipe delete</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock('../../../../../src/ui/hooks/useOpenEntry', () => ({
  useOpenEntry: () => ({openExpense: jest.fn(), openIncome: jest.fn(), showsRepeat: false}),
}));
// Which entries a let-go settlement links is its own suite's (settleService.pair); here one is linked.
jest.mock('../../../../../src/data/services/settlementPair', () => ({
  ...jest.requireActual('../../../../../src/data/services/settlementPair'),
  getLinkedEntry: jest.fn(),
}));

let seed: AccountsSeed;
let zepto: ExpenseWithCategory;
beforeEach(async () => {
  seed = await seedAccounts();
  const id = await services.createExpense(seed.userId, 'Zepto', 223, '', seed.snacks, '2026-11-12T10:00:00');
  const row = await getExpenseById(id);
  if (!row) {
    throw new Error('seed: Zepto was not written');
  }
  zepto = row;
  jest.mocked(getLinkedEntry).mockResolvedValue(null);
  setMockTranslations({
    'transaction.deleted': "Deleted '{{title}}' {{amount}}",
    'transaction.undoDeleting': "Undo deleting '{{title}}' {{amount}}",
  });
});
afterEach(() => {
  setMockTranslations({});
  jest.useRealTimers();
});

const show = () => renderInApp(<TransactionList allExpenses={[zepto]} targetMonth="2026-11" />);
const swipeDelete = async () => {
  await fireEvent.press(screen.getByText('swipe delete'));
  await act(() => new Promise<void>(resolve => setImmediate(resolve))); // the link look-up
};

it('names the row in the strip, hides it, and Undo brings it back without writing', async () => {
  await show();
  await swipeDelete();
  expect(screen.getByText("Deleted 'Zepto' ₹223")).toBeTruthy();
  expect(screen.queryByText('Zepto')).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: "Undo deleting 'Zepto' ₹223"}));
  expect(screen.getByText('Zepto')).toBeTruthy();
  expect(await getExpenseById(zepto.id)).not.toBeNull();
});

it('writes the delete once the window closes', async () => {
  jest.useFakeTimers({advanceTimers: true});
  await show();
  await swipeDelete();
  await act(async () => {
    jest.advanceTimersByTime(8000);
  });
  await waitFor(async () => expect(await getExpenseById(zepto.id)).toBeNull());
});

it('a let-go settlement expense asks first, naming the linked row, and deletes at once', async () => {
  jest.mocked(getLinkedEntry).mockResolvedValue({kind: 'debt', id: 'd1', title: 'Settled up', amount: 223});
  await show();
  await swipeDelete();
  expect(screen.queryByTestId('undo-card')).toBeNull();
  await fireEvent.press(await screen.findByRole('button', {name: 'debts.linkedDeleteOk'}));
  await waitFor(async () => expect(await getExpenseById(zepto.id)).toBeNull());
  expect(screen.queryByTestId('undo-card')).toBeNull();
});

// HOME-026 (owner ruling A6): while a refund's delete waits on the undo strip, its expense's row still
// said "₹50 refunded" though the figures had dropped it. The row's note drops with them at once.
it('drops a refund waiting on the undo strip from its expense row’s "refunded" note at once', async () => {
  setMockTranslations({
    'transaction.deleted': "Deleted '{{title}}' {{amount}}",
    'refund.refunded': '{{amount}} refunded',
  });
  const refund = {
    id: 'refund-1',
    expenseId: String(zepto.id),
    amount: 50,
    date: '2026-11-13T10:00:00',
    note: '',
    title: 'Zepto',
    categoryId: seed.snacks,
  };
  await renderInApp(
    <TransactionList
      allExpenses={[zepto]}
      refunds={[refund]}
      refundedByExpense={{[String(zepto.id)]: 50}}
      targetMonth="2026-11"
    />,
  );
  expect(screen.getByText('₹50 refunded')).toBeTruthy();
  // Newest first: the refund (13 Nov) is the first row.
  const first = screen.getAllByText('swipe delete')[0];
  if (first === undefined) throw new Error('no rows');
  await fireEvent.press(first);
  await act(() => new Promise<void>(resolve => setImmediate(resolve)));
  expect(screen.getByLabelText('transaction.undoDeletingRefund')).toBeTruthy(); // the refund waits on the strip
  expect(screen.getAllByText('Zepto')).toHaveLength(1);
  expect(screen.queryByText('₹50 refunded')).toBeNull();
});
