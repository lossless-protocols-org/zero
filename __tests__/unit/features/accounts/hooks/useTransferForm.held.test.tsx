/**
 * F114 (A-086, I-071, B08; ruling A1): "After this" on Move money shows the
 * balance the save will leave. A move a count holds (a check dated after its
 * day, or a check of its day the move was not made after) leaves the balance
 * as it is; a move made after today's check moves money. Checked against the
 * balances read after the save.
 */
import {act, waitFor} from '@testing-library/react-native';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import * as netWorthService from '../../../../../src/data/services/netWorthService';
import {getAccountBalance} from '../../../../../src/data/services/netWorthService';
import {clearErrorLog, getErrorLog} from '../../../../../src/platform/errorLog';
import {createTransfer} from '../../../../../src/data/services/transferService';
import {balanceAfterMove, useTransferForm} from '../../../../../src/features/accounts/hooks/useTransferForm';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

const tick = () => new Promise(resolve => setTimeout(resolve, 5));

let seed: AccountsSeed;
const today = todayIsoDay();
const yesterday = shiftIsoDay(today, -1);
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0 (default), bank 5,000
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: today, note: ''});
  await tick();
});

const balanceOf = async (accountId: string) => (await getAccountBalance(seed.userId, accountId, today)).balance;

const openForm = async (transferId?: string) => {
  const hook = await renderHookInApp(() =>
    useTransferForm(transferId, transferId ? {} : {fromAccountId: seed.bank, toAccountId: seed.cash}),
  );
  await waitFor(() => expect(hook.result.current.from?.key).toBe(`a:${seed.bank}`));
  return hook;
};

const afterThis = (form: ReturnType<typeof useTransferForm>, value: number) => ({
  from: form.from ? balanceAfterMove(form.from, -1, value, form.original) : NaN,
  to: form.to ? balanceAfterMove(form.to, 1, value, form.original) : NaN,
});

it("shows the checked balance unchanged for a move on or before a check's day, as the save leaves it", async () => {
  const {result} = await openForm();
  await act(async () => result.current.setPickerDate(`${yesterday}T09:00:00`));
  await act(async () => result.current.setAmount('1000'));
  await waitFor(() => expect(result.current.from?.moveCounts).toBe(false));
  const promised = afterThis(result.current, 1000);
  expect(promised).toEqual({from: 5000, to: 1000});
  await act(async () => result.current.save());
  expect({from: await balanceOf(seed.bank), to: await balanceOf(seed.cash)}).toEqual(promised);
});

it("a move made after today's check moves the money, as the save does", async () => {
  const {result} = await openForm();
  await act(async () => result.current.setAmount('1000'));
  await waitFor(() => expect(result.current.from?.moveCounts).toBe(true));
  const promised = afterThis(result.current, 1000);
  expect(promised).toEqual({from: 4000, to: 1000});
  await act(async () => result.current.save());
  expect({from: await balanceOf(seed.bank), to: await balanceOf(seed.cash)}).toEqual(promised);
});

// Phase 4 review (silent failures): when whether a count holds the move could not be read, "After
// this" assumed it counts and showed a balance the save may not leave. It shows nothing until read,
// and an answer read for another day or other ends is never used for this one.
it('has no after-balance while it cannot tell whether a count holds the move, and logs why', async () => {
  clearErrorLog();
  const {result} = await openForm();
  await waitFor(() => expect(result.current.afterKnown).toBe(true));
  jest.spyOn(netWorthService, 'countsInBalance').mockRejectedValue(new Error('balance read failed'));
  await act(async () => result.current.setPickerDate(`${yesterday}T09:00:00`));
  await act(async () => tick());
  expect(result.current.afterKnown).toBe(false);
  expect(result.current.from?.moveCounts).toBeUndefined(); // the earlier day's answer is not reused
  expect(getErrorLog().some(entry => entry.message.includes('balance read failed'))).toBe(true);
  jest.restoreAllMocks();
});

it('editing a move a check holds: the balance never had it, and keeps not having it', async () => {
  const id = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.cash,
    amount: 1000,
    date: yesterday,
    note: '',
  });
  const {result} = await openForm(id);
  await waitFor(() => expect(result.current.from?.originalCounts).toBe(false));
  await act(async () => result.current.setAmount('1500'));
  const promised = afterThis(result.current, 1500);
  expect(promised).toEqual({from: 5000, to: 1500});
  await act(async () => result.current.save());
  expect({from: await balanceOf(seed.bank), to: await balanceOf(seed.cash)}).toEqual(promised);
});

describe('balanceAfterMove with counts', () => {
  const original = {fromKey: 'a:hdfc', toKey: 'a:fund', amount: 2000};
  it('a move a count holds leaves the balance as it is', () => {
    expect(balanceAfterMove({key: 'a:hdfc', balance: 5000, moveCounts: false}, -1, 500, null)).toBe(5000);
  });
  it('an edited move a count held is not taken out first', () => {
    expect(
      balanceAfterMove({key: 'a:hdfc', balance: 5000, originalCounts: false, moveCounts: true}, -1, 500, original),
    ).toBe(4500);
  });
});
