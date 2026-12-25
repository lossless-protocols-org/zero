/**
 * Reports' whole sum (thesis Result 4, S4, S6): for a period, Money in,
 * Spent, Kept, Value change, Unexplained and gross Unexplained, and the
 * change in net worth they add up to; the moves between accounts are counted
 * apart (the day screen's sentence). Nothing is read without Pro.
 */
import {act, waitFor} from '@testing-library/react-native';
import * as netWorth from '../../../../src/data/services/netWorthService';
import {acceptCheckpoint} from '../../../../src/data/services/checkpointService';
import {createTransfer} from '../../../../src/data/services/transferService';
import {usePeriodArticulation} from '../../../../src/ui/hooks/usePeriodArticulation';
import {resetEntitlement, setEntitlement} from '../../../harness/mocks/entitlement';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';
import {renderHookInApp} from '../../../harness/render';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../src/pro/entitlementStore', () =>
  require('../../../harness/mocks/entitlement').entitlementStoreMock(),
);

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  // The bank held 5,000; counted at 4,700: 300 the entries do not explain.
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4700, date: '2026-11-10', note: ''});
  await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.cash,
    amount: 200,
    date: '2026-11-12',
    note: '',
  });
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.restoreAllMocks();
});

it('with Pro: the period’s gaps, and a change in net worth that is Kept + value change + Unexplained', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const {result} = await renderHookInApp(() => usePeriodArticulation('2026-11-01', '2026-11-30'));
  await waitFor(() => expect(result.current).not.toBeNull());
  const sum = result.current;
  expect(sum?.adjustments).toBe(-300);
  expect(sum?.grossAdjustments).toBe(300);
  expect(sum?.revaluations).toBe(0);
  expect(sum?.netWorthChange).toBe((sum?.kept ?? 0) + (sum?.revaluations ?? 0) + (sum?.adjustments ?? 0));
  expect(sum?.holds).toBe(true);
});

it('counts the moves dated in the days asked for, and only those', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  const day = await renderHookInApp(() => usePeriodArticulation('2026-11-12', '2026-11-12'));
  await waitFor(() => expect(day.result.current?.moveCount).toBe(1));
  const other = await renderHookInApp(() => usePeriodArticulation('2026-11-11', '2026-11-11'));
  await waitFor(() => expect(other.result.current?.moveCount).toBe(0));
});

it('without Pro: null, and nothing is read', async () => {
  const spy = jest.spyOn(netWorth, 'articulate');
  const {result} = await renderHookInApp(() => usePeriodArticulation('2026-11-01', '2026-11-30'));
  await act(() => Promise.resolve());
  expect(result.current).toBeNull();
  expect(spy).not.toHaveBeenCalled();
});
