/**
 * Home's "Value change · Unexplained" line (board a-home, thesis S4 and S6):
 * the month's gap totals with gross Unexplained, Pro only.
 */
import {act, waitFor} from '@testing-library/react-native';
import {useMonthGaps} from '../../../../../src/features/spending/hooks/useMonthGaps';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import {periodFor, periodKeyOf} from '../../../../../src/domain/period';
import {todayIsoDay} from '../../../../../src/domain/dates';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderHookInApp} from '../../../../harness/render';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

afterEach(async () => {
  await act(async () => resetEntitlement());
});

const thisMonth = () => periodFor(periodKeyOf(new Date()));

it('is not there without Pro', async () => {
  await seedAccounts();
  const {result} = await renderHookInApp(() => useMonthGaps(thisMonth()));
  expect(result.current).toBeNull();
});

it('with Pro, a count this month that the entries do not explain is Unexplained, with its gross', async () => {
  const seed = await seedAccounts();
  // The bank's entries give 5,000; it is counted at 4,850.
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, date: todayIsoDay(), balance: 4850, note: ''});
  await act(async () => setEntitlement({state: 'subscribed'}));
  const period = thisMonth();
  const {result} = await renderHookInApp(() => useMonthGaps(period));
  await waitFor(() => expect(result.current).not.toBeNull());
  expect(result.current).toEqual({revaluations: 0, adjustments: -150, grossAdjustments: 150});
});
