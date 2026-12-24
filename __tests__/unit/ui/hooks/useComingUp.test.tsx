/**
 * What a coming-up row says (boards a-home, a-comingup): the rule's category
 * and account by name, "tomorrow" or the day, and whether Paid and Skip
 * apply (only to the occurrence the rule waits on next, with a fixed amount).
 */
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {useComingUp, useComingUpActions} from '../../../../src/ui/hooks/useComingUp';
import {useUndo} from '../../../../src/ui/context/UndoContext';
import {getRules} from '../../../../src/data/services/recurringService';
import {database} from '../../../../src/data/database/database';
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

/** R1, owner ruling D-N: Paid is a write, so its named undo reverses it. */
it('Paid names what it recorded, and Undo takes the entry back and waits on that occurrence again', async () => {
  const seed = await seedAccounts();
  const today = todayIsoDay();
  const rule = await seedRule(seed, {title: 'Netflix', amount: 199, startDate: today}, today);
  const due: Due = {ruleId: rule, index: 0, day: today, title: 'Netflix', target: 'expense', amount: 199, leaves: true};
  const {result} = await renderHookInApp(() => ({
    list: useComingUp([due], true),
    actions: useComingUpActions(),
    undo: useUndo(),
  }));
  await waitFor(() => expect(result.current.list.rows[0]?.actionable).toBe(true));
  const [row] = result.current.list.rows;
  if (!row) {
    throw new Error('the coming-up row is missing');
  }
  const expenses = () => database.get('expenses').query().fetchCount();
  await act(() => result.current.actions.paid(row));
  expect(await expenses()).toBe(1);
  expect(result.current.undo.showing).toBe(true);
  expect(screen.getByText('recurring.paidUndo')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', {name: 'recurring.undoPaying'}));
  await waitFor(async () => expect(await expenses()).toBe(0));
  const [after] = await getRules(seed.userId);
  expect(after?.nextIndex).toBe(0);
});

/** Audit 2026-12-24 (B115, case CU-109): a move may have no name and has no category to be called by. */
it('calls an untitled move by where it goes, on its row and for its rule', async () => {
  const seed = await seedAccounts();
  const today = todayIsoDay();
  const move = {target: 'transfer', title: '', categoryId: '', amount: 500, startDate: today} as const;
  const toFund = await seedRule(seed, {...move, accountId: seed.bank, toAccountId: seed.fund}, today);
  const toCard = await seedRule(seed, {...move, accountId: seed.bank, toAccountId: seed.card}, today);
  const due = (ruleId: string): Due => ({
    ruleId,
    index: 0,
    day: today,
    title: '',
    target: 'transfer',
    amount: 500,
    leaves: true,
  });
  const {result} = await renderHookInApp(() => useComingUp([due(toFund), due(toCard)], true));
  await waitFor(() => expect(result.current.rules).toHaveLength(2));
  expect(result.current.rows.map(row => row.title)).toEqual(['recurring.moveTo', 'recurring.payBill']);
  const rule = result.current.rules.find(found => found.id === toFund);
  expect(rule && result.current.titleOf(rule)).toBe('recurring.moveTo');
});
