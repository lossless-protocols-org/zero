/**
 * M32 review (v2.7.1): the Reports donut grouped expenses by the name it
 * shows. Once seeded names are translated, a seeded "Food" shown as "Comida"
 * and a category the user typed as "Comida" merged into one slice — summed,
 * and tapping it opened only one of them. Slices are keyed by category id.
 *
 * Tickets: R2. Fix run F1: F61 (A-021, I-112: the chart was said as "Reports").
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {CategoryDonut} from '../../../../../src/features/reports/components/CategoryDonut';
import {renderWithTheme} from '../../../../harness/render';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {StorageService} from '../../../../../src/platform/storage';

jest.mock('../../../../../src/platform/navigationUtils', () => ({navigate: jest.fn()}));
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
// Amounts as plain numbers, so the legend reads `name · amount · share`.
jest.mock('../../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => String(n)}));

type Transactions = React.ComponentProps<typeof CategoryDonut>['transactions'];

/** Every text on screen, in order: the legend draws name, amount and share per slice. */
const texts = () => screen.container.queryAll(node => node.type === 'Text').map(node => node.children.join(''));

beforeAll(() => setMockTranslations({'defaultCategories.food': 'Comida'}));
// RP6: the eye's hint is the first text on a first view (HintDisclosure); each test is one.
beforeEach(() => StorageService.setNumber('hint_seen_reports.eyeHint', 0));

it('keeps a translated seed name and a same-named user category apart', async () => {
  // Only the fields the donut reads; the cast stands in for the full row type.
  const transactions = [
    {id: 'e1', amount: 10, category: {id: 'seed', name: 'Food', color: '#111111', icon: 'utensils-crossed'}},
    {id: 'e2', amount: 5, category: {id: 'mine', name: 'Comida', color: '#222222', icon: 'pizza'}},
    {id: 'e3', amount: 2, category: {id: 'seed', name: 'Food', color: '#111111', icon: 'utensils-crossed'}},
  ] as unknown as Transactions;
  await renderWithTheme(<CategoryDonut transactions={transactions} categoryBudgets={{}} yearMonth="2026-10" />);
  expect(texts()).toEqual(['reports.eyeHint', 'Comida', '12', '71%', 'Comida', '5', '29%']);
});

it('nets refunds per category: a category refunded past its spending gets no wedge and its total as it is (G16)', async () => {
  // Signed spend rows: refunds are negative under their expense's category.
  const transactions: Transactions = [
    {amount: 3000, category: {id: 'shop', name: 'Shopping', color: '#333333', icon: 'bag'}},
    {amount: -1200, category: {id: 'shop', name: 'Shopping', color: '#333333', icon: 'bag'}},
    {amount: 0.1, category: {id: 'food', name: 'Food', color: '#111111', icon: 'pizza'}},
    {amount: 0.2, category: {id: 'food', name: 'Food', color: '#111111', icon: 'pizza'}},
    {amount: -500, category: {id: 'coat', name: 'Coats', color: '#444444', icon: 'shirt'}},
  ];
  await renderWithTheme(<CategoryDonut transactions={transactions} categoryBudgets={{}} yearMonth="2026-11" />);
  // Two wedges: Shopping nets to 1800 and the food cents add up exactly (no
  // 0.30000000000000004); Coats, refunded past its spending, is a row below zero with no share,
  // so the rows add up to the period's Spent. A share under one percent reads "<1%".
  // Seeded names show through their copy keys (Food has a translation set above).
  expect(texts()).toEqual([
    'reports.eyeHint',
    'defaultCategories.shopping',
    '1800',
    '100%',
    'Comida',
    '0.3',
    'reports.underOnePercent',
    'Coats',
    '−500',
    '–',
  ]);
});

it('labels the chart as spending by category, not with the screen title', async () => {
  const transactions: Transactions = [
    {amount: 30, category: {id: 'food', name: 'Food', color: '#111111', icon: 'pizza'}},
  ];
  await renderWithTheme(<CategoryDonut transactions={transactions} categoryBudgets={{}} yearMonth="2026-11" />);
  expect(screen.queryByLabelText('reports.title')).toBeNull();
  expect(screen.getByLabelText('reports.donutLabel')).toBeTruthy();
});
