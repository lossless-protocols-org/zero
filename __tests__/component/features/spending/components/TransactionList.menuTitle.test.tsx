/**
 * R3 (design audit 2026-12): the long-press menu of a list row is titled with
 * what the row is ("Zepto · ₹223 · 12 Nov"), so the menu says which entry
 * Delete or Edit will act on; it used to show the title alone (two "Lunch"
 * rows read the same) and a refund's menu said only "Edit refund".
 * Real LokiJS database; the row's swipe container is the stand-in.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {TransactionList} from '../../../../../src/features/spending/components/TransactionList';
import {getExpenseById} from '../../../../../src/data/services/expenseService';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
// The menu itself is RowActionsSheet's suite: here, what title each row hands it.
jest.mock('../../../../../src/ui/atoms/SwipeableRow', () => {
  const {Text, View} = require('react-native');
  return {
    SwipeableRow: (props: {children: React.ReactNode; menuTitle?: string}) => (
      <View>
        {props.children}
        <Text testID="menu-title">{props.menuTitle}</Text>
      </View>
    ),
  };
});
jest.mock('../../../../../src/ui/hooks/useOpenEntry', () => ({
  useOpenEntry: () => ({openExpense: jest.fn(), openIncome: jest.fn(), showsRepeat: false}),
}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
});

const titles = () => screen.getAllByTestId('menu-title').map(node => node.props['children'] as string);

it('an expense: title · amount · day', async () => {
  const id = await services.createExpense(seed.userId, 'Zepto', 223, '', seed.snacks, '2026-11-12T10:00:00');
  const zepto = await getExpenseById(id);
  if (!zepto) {
    throw new Error('seed: Zepto was not written');
  }
  await renderInApp(<TransactionList allExpenses={[zepto]} targetMonth="2026-11" />);
  expect(titles()).toEqual(['Zepto · ₹223 · Nov 12']);
});

it('a refund: what it is on · the amount back · its day', async () => {
  await renderInApp(
    <TransactionList
      allExpenses={[]}
      refunds={[
        {
          id: 'r1',
          expenseId: 'e1',
          amount: 40,
          date: '2026-11-14T00:00:00',
          note: '',
          title: 'Zepto',
          categoryId: seed.snacks,
        },
      ]}
      targetMonth="2026-11"
    />,
  );
  expect(titles()).toEqual(['Zepto · ₹40 · Nov 14']);
});
