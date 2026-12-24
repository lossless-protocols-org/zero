/**
 * Audit 2026-12-24 (B115, case CU-109): a move saved with no name has no category to be called
 * by, so its row had an empty title. It is called by where it goes, as its line already says.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {RuleRow} from '../../../../../src/features/recurring/components/RuleRow';
import type {RuleData} from '../../../../../src/data/services/recurringService';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

const move: RuleData = {
  id: 'r1',
  target: 'transfer',
  title: '',
  categoryId: '',
  accountId: 'a1',
  toAccountId: 'a2',
  amount: 500,
  cadence: 'monthly',
  interval: 1,
  startDate: '2026-12-31',
  endDate: null,
  remindDaysBefore: null,
  nextRun: '2026-12-31',
  nextIndex: 0,
  status: 'active',
};

beforeEach(() =>
  setMockTranslations({
    'recurring.moveTo': 'Move to {{account}}',
    'recurring.payBill': 'Pay {{account}} bill',
    'recurring.rowA11y': '{{title}}, {{amount}}, {{schedule}}',
  }),
);
afterEach(() => setMockTranslations({}));

it('titles an untitled move "Move to <account>"', async () => {
  await renderInApp(<RuleRow rule={move} category={undefined} toAccount="Fund F" onPress={jest.fn()} />);
  expect(screen.getByText('Move to Fund F')).toBeTruthy();
  expect(screen.getByLabelText(/^Move to Fund F, /)).toBeTruthy();
});

it('titles an untitled move into a card "Pay <card> bill"', async () => {
  await renderInApp(<RuleRow rule={move} category={undefined} toAccount="Amex" paysBill onPress={jest.fn()} />);
  expect(screen.getByText('Pay Amex bill')).toBeTruthy();
});

it('keeps a name the user gave', async () => {
  await renderInApp(
    <RuleRow rule={{...move, title: 'SIP'}} category={undefined} toAccount="Fund F" onPress={jest.fn()} />,
  );
  expect(screen.getByText('SIP')).toBeTruthy();
});
