/**
 * What a coming-up row says (boards a-home, a-comingup): the rule's category
 * and account by name, "tomorrow" or the day, and whether Paid and Skip
 * apply (only to the occurrence the rule waits on next, with a fixed amount).
 */
import {waitFor} from '@testing-library/react-native';
import {useComingUp} from '../../../../src/ui/hooks/useComingUp';
import {shiftIsoDay, todayIsoDay} from '../../../../src/domain/dates';
import type {Due} from '../../../../src/domain/commitments';
import {seedAccounts} from '../../../harness/accountsSeed';
import {seedRule} from '../../../harness/recurringSeed';
import {renderHookInApp} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../harness/mocks/focusEffect'),
}));

it('names the category and the account, says tomorrow, and offers Paid and Skip on the next one only', async () => {
  const seed = await seedAccounts();
  const tomorrow = shiftIsoDay(todayIsoDay(), 1);
  const rule = await seedRule(seed, {title: 'Netflix', amount: 199, startDate: tomorrow}, todayIsoDay());
  const due = (index: number, day: string): Due => ({
    ruleId: rule,
    index,
    day,
    title: 'Netflix',
    target: 'expense',
    amount: 199,
    leaves: true,
  });
  const {result} = await renderHookInApp(() => useComingUp([due(0, tomorrow), due(1, '2099-01-01')], true));
  await waitFor(() => expect(result.current.rules).toHaveLength(1));
  const [next, later] = result.current.rows;
  expect(next).toMatchObject({account: 'HDFC', when: 'recurring.whenTomorrowLower', actionable: true});
  expect(next?.category?.name).toBe('Snacks');
  expect(later?.actionable).toBe(false);
});

it('reads nothing when it is off', async () => {
  await seedAccounts();
  const {result} = await renderHookInApp(() => useComingUp([], false));
  expect(result.current.rules).toEqual([]);
  expect(result.current.rows).toEqual([]);
});
