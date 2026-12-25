/**
 * RP6 (design audit 2026-12): the eye beside each category leaves it out of
 * the chart, and nothing on screen said so. One quiet line above the list
 * says it for the first three views (HintDisclosure), then folds into an (i)
 * that still carries it for a screen reader. The eye stays.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {CategoryDonut} from '../../../../../src/features/reports/components/CategoryDonut';
import {StorageService} from '../../../../../src/platform/storage';
import {renderWithTheme} from '../../../../harness/render';

jest.mock('../../../../../src/platform/navigationUtils', () => ({navigate: jest.fn()}));
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => String(n)}));

type Transactions = React.ComponentProps<typeof CategoryDonut>['transactions'];
const transactions: Transactions = [
  {amount: 300, category: {id: 'food', name: 'Food', color: '#111111', icon: 'pizza'}},
];

beforeEach(() => StorageService.setNumber('hint_seen_reports.eyeHint', 0));

it('says what the eye does on a first view', async () => {
  await renderWithTheme(<CategoryDonut transactions={transactions} categoryBudgets={{}} yearMonth="2026-11" />);
  expect(screen.getByText('reports.eyeHint')).toBeTruthy();
});

it('after three views it is an (i) that still carries the words', async () => {
  StorageService.setNumber('hint_seen_reports.eyeHint', 3);
  await renderWithTheme(<CategoryDonut transactions={transactions} categoryBudgets={{}} yearMonth="2026-11" />);
  expect(screen.queryByText('reports.eyeHint')).toBeNull();
  expect(screen.getByRole('button', {name: 'reports.eyeHint'})).toBeTruthy();
});
