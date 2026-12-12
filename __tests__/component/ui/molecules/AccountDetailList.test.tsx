/**
 * The body of an account's or a person's screen (fix run F1):
 * - F132 (A-072, I-091, B19): a person whose month's moves net to zero still
 *   gets the period table; "no moves" is said only when there were none;
 * - F158 (I-099): a person with nothing yet gets one empty message, with no
 *   "below zero" legend over figures that are not there;
 * - F148 (I-061): the list does not anchor on a row, so a re-read opens at the top;
 * - F161 (I-201): the fold never cuts a day, so a day's header sums the whole day;
 * - F129 (A-069), its list part: "Nothing before" only once every row of the month is shown.
 */
import React from 'react';
import {screen} from '@testing-library/react-native';
import {AccountDetailList} from '../../../../src/ui/molecules/AccountDetailList';
import type {AccountView, ShownEntry} from '../../../../src/ui/hooks/usePersonDetail';
import type {AccountEntry} from '../../../../src/data/services/netWorthService';
import {renderInApp} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
// The list's own props, as the list is handed them (FlashList itself is drawn as it is).
const mockListProps: Array<{maintainVisibleContentPosition?: unknown}> = [];
jest.mock('@shopify/flash-list', () => {
  const actual = jest.requireActual('@shopify/flash-list');
  const {createElement, forwardRef} = require('react');
  return {
    ...actual,
    FlashList: forwardRef((props: {maintainVisibleContentPosition?: unknown}, ref: unknown) => {
      mockListProps.push(props);
      return createElement(actual.FlashList, {...props, ref});
    }),
  };
});
// The swipe needs the gesture runtime; a row is its content here.
jest.mock('../../../../src/ui/atoms/SwipeableRow', () => ({
  SwipeableRow: ({children}: {children: React.ReactNode}) => children,
}));

const ZERO = {
  start: 0,
  end: 0,
  opening: 0,
  received: 0,
  spent: 0,
  moves: 0,
  revaluations: 0,
  adjustments: 0,
  grossAdjustments: 0,
};

const row = (id: string, amount: number, date: string, kind: AccountEntry['kind'] = 'transferOut'): ShownEntry => ({
  entry: {kind, id, date, amount, label: 'Cash', note: ''},
  effect: amount,
});

const personView = (entries: ShownEntry[], older: ShownEntry[] | null = null): AccountView => ({
  name: 'Asha',
  type: null,
  side: 'held',
  priced: false,
  active: true,
  balance: 0,
  lastCount: null,
  entriesSinceCount: false,
  period: ZERO,
  after: '2026-11-30',
  entries,
  older,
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

it('shows the period table for a person whose moves this month net to zero', async () => {
  await show(
    personView([
      row('a', 1000, '2026-12-07T12:00:00', 'personOut'),
      row('b', -500, '2026-12-07T11:00:00', 'personIn'),
      row('c', -500, '2026-12-07T10:00:00', 'personIn'),
    ]),
  );
  expect(screen.queryByText('accounts.personPeriodAllNil')).toBeNull();
  expect(screen.getByText('accounts.movesLine')).toBeTruthy();
});

it('shows one empty message and no legend for a person with nothing yet', async () => {
  await show(personView([]));
  const said = ['accounts.personPeriodAllNil', 'accounts.personNoEntries'].filter(key => screen.queryByText(key));
  expect(said).toHaveLength(1);
  expect(screen.queryByText('accounts.belowZeroOwe')).toBeNull();
});

it('turns off content anchoring so a re-read opens at the top', async () => {
  await show(personView([row('a', 100, '2026-12-07T12:00:00', 'personOut')]));
  expect(mockListProps.at(-1)?.maintainVisibleContentPosition).toEqual({disabled: true});
});

it('sums a whole day in its header even when some of its rows are folded', async () => {
  // 17 moves of 1 out, all today: the fold at 15 rows must not cut the day.
  const rows = Array.from({length: 17}, (_, i) =>
    row(`m${i}`, -1, `2026-12-08T${String(23 - i).padStart(2, '0')}:00:00`),
  );
  await show({...personView(rows), type: 'bank', name: 'Test R'});
  expect(screen.getAllByText(/17/).length).toBeGreaterThan(0);
  expect(screen.queryByText('accounts.earlierMore')).toBeNull();
  expect(screen.queryByText('accounts.earlierInMore')).toBeNull();
});

it('says there is nothing before the month only once every row of the month is shown', async () => {
  const rows = Array.from({length: 17}, (_, i) =>
    row(`m${i}`, -1, `2026-12-${String(20 - i).padStart(2, '0')}T10:00:00`),
  );
  await show(personView(rows, []));
  expect(screen.getByText('accounts.earlierInMore')).toBeTruthy();
  expect(screen.queryByText('accounts.nothingBefore')).toBeNull();
});
