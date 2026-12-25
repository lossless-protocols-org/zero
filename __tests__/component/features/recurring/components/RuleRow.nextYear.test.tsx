/**
 * Launch fix run (Wave 0 finding): a rule that runs every 8 years read
 * "next 1 Dec" when its next run is in 2034. The line names the year when
 * the next run is not in this year, and stays short when it is.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {RuleRow} from '../../../../../src/features/recurring/components/RuleRow';
import type {RuleData} from '../../../../../src/data/services/recurringService';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

const year = new Date().getFullYear();
const rule = (nextRun: string): RuleData => ({
  id: 'r1',
  target: 'expense',
  title: 'Passport',
  categoryId: 'c1',
  accountId: 'a1',
  toAccountId: null,
  amount: 1500,
  cadence: 'yearly',
  interval: 8,
  startDate: nextRun,
  endDate: null,
  remindDaysBefore: null,
  nextRun,
  nextIndex: 0,
  status: 'active',
});
const show = (nextRun: string) =>
  renderInApp(<RuleRow rule={rule(nextRun)} category={undefined} toAccount="" onPress={jest.fn()} />);

beforeEach(() => setMockTranslations({'recurring.nextOn': 'next {{date}}'}));
afterEach(() => setMockTranslations({}));

it('names the year of a next run that is not in this year', async () => {
  await show(`${year + 8}-12-01`);
  expect(screen.getByText(new RegExp(`next .*${year + 8}`))).toBeTruthy();
});

it('names no year for a next run in this year', async () => {
  await show(`${year}-12-31`);
  const line = screen.getByText(/next /);
  expect(String(line.props['children'])).not.toContain(String(year));
});
