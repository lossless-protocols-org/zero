/**
 * Reconcile's preview (P8 review): an answer that arrives after the input
 * changed is not shown, so clearing the field never brings back the gap of a
 * number that is gone.
 */
import {act, waitFor} from '@testing-library/react-native';
import * as checkpoints from '../../../../../src/data/services/checkpointService';
import {useReconcile} from '../../../../../src/features/accounts/hooks/useReconcile';
import {getAccountCounts} from '../../../../../src/data/services/netWorthService';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderHookInApp} from '../../../../harness/render';
import {answerNextDialog, dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

afterEach(() => jest.restoreAllMocks());

it('an answer for a number since cleared is dropped', async () => {
  const seed = await seedAccounts();
  let release: (value: {derived: number; gap: number}) => void = () => undefined;
  jest.spyOn(checkpoints, 'previewCheckpoint').mockImplementation(
    () =>
      new Promise(resolve => {
        release = resolve;
      }),
  );
  const {result} = await renderHookInApp(() => useReconcile(seed.bank));
  await waitFor(() => expect(result.current.account).not.toBeNull());
  await act(async () => result.current.setBalance('100'));
  await act(async () => result.current.setBalance(''));
  await act(async () => release({derived: 5000, gap: -4900}));
  expect(result.current.preview).toBeNull();
});

describe('A1: a check opened from its row is edited in place, or removed', () => {
  beforeEach(() => resetDialogs());

  it('prefills the check and saves over the same one, with its gap worked out again', async () => {
    const seed = await seedAccounts(); // HDFC 5,000 from the start
    const day = shiftIsoDay(todayIsoDay(), -1);
    const {id} = await checkpoints.acceptCheckpoint(seed.userId, {
      accountId: seed.bank,
      balance: 5100,
      date: day,
      note: '',
    });
    const {result} = await renderHookInApp(() => useReconcile(seed.bank, id));
    await waitFor(() => expect(result.current.balance).toBe('5100'));
    expect(result.current.editing).toBe(true);
    expect(result.current.day).toBe(day);
    await act(async () => result.current.setBalance('5000'));
    await waitFor(() => expect(result.current.isValid).toBe(true));
    await act(async () => result.current.save());
    const counts = await getAccountCounts(seed.userId, seed.bank);
    expect(counts).toEqual([expect.objectContaining({id, date: day, balance: 5000, gap: 0})]);
    expect(goBack).toHaveBeenCalled();
  });

  it('a card check is typed as owed and saved below zero, still one check', async () => {
    const seed = await seedAccounts(); // Amex owing 1,500
    const {id} = await checkpoints.acceptCheckpoint(seed.userId, {
      accountId: seed.card,
      balance: -1500,
      date: todayIsoDay(),
      note: '',
    });
    const {result} = await renderHookInApp(() => useReconcile(seed.card, id));
    await waitFor(() => expect(result.current.balance).toBe('1500'));
    await act(async () => result.current.setBalance('1600'));
    await waitFor(() => expect(result.current.isValid).toBe(true));
    await act(async () => result.current.save());
    expect(await getAccountCounts(seed.userId, seed.card)).toEqual([
      expect.objectContaining({id, balance: -1600, gap: -100}),
    ]);
  });

  it('"Remove this check" asks first, as a danger, then removes it', async () => {
    const seed = await seedAccounts();
    const {id} = await checkpoints.acceptCheckpoint(seed.userId, {
      accountId: seed.bank,
      balance: 5100,
      date: todayIsoDay(),
      note: '',
    });
    const {result} = await renderHookInApp(() => useReconcile(seed.bank, id));
    await waitFor(() => expect(result.current.editing).toBe(true));
    answerNextDialog(false);
    await act(async () => result.current.remove());
    expect(await getAccountCounts(seed.userId, seed.bank)).toHaveLength(1);
    await act(async () => result.current.remove());
    expect(dialogsSaid()).toEqual([
      'warning: accounts.removeCheckpointConfirm',
      'warning: accounts.removeCheckpointConfirm',
    ]);
    expect(await getAccountCounts(seed.userId, seed.bank)).toEqual([]);
  });
});

// F151: HDFC holds 5,000 from the start, checked again two days ago. A check on a day before that one
// is not the starting count, and the later check still stands: the balance from then on is unchanged,
// so the form must know that later day (the screen then does not promise "your balance becomes").
it('says a later check still stands when a past day is checked', async () => {
  const seed = await seedAccounts();
  const later = shiftIsoDay(todayIsoDay(), -2);
  const past = shiftIsoDay(todayIsoDay(), -5);
  await checkpoints.acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: later, note: ''});
  const {result} = await renderHookInApp(() => useReconcile(seed.bank));
  await waitFor(() => expect(result.current.account).not.toBeNull());
  await act(async () => result.current.setPickerDate(`${past}T12:00:00`));
  await act(async () => result.current.setBalance('4800'));
  await waitFor(() => expect(result.current.preview).not.toBeNull());
  expect(result.current.preview?.starting).toBeUndefined();
  expect(result.current.laterCount).toBe(later);
  // Checked today, nothing is later.
  await act(async () => result.current.setPickerDate(`${todayIsoDay()}T12:00:00`));
  await waitFor(() => expect(result.current.day).toBe(todayIsoDay()));
  await waitFor(() => expect(result.current.preview).not.toBeNull());
  expect(result.current.laterCount).toBeNull();
});

describe('audit 2026-12-24', () => {
  // B110: `saving` is render state, so two taps in one frame both read it as false.
  it('B110: Save pressed twice in one frame writes one check and leaves once', async () => {
    const seed = await seedAccounts();
    jest.mocked(goBack).mockClear();
    const {result} = await renderHookInApp(() => useReconcile(seed.bank));
    await waitFor(() => expect(result.current.account).not.toBeNull());
    await act(async () => result.current.setBalance('4900'));
    await waitFor(() => expect(result.current.isValid).toBe(true));
    await act(async () => {
      const first = result.current.save();
      const second = result.current.save();
      await Promise.all([first, second]);
    });
    expect(await getAccountCounts(seed.userId, seed.bank)).toHaveLength(1);
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  // B162: the move and money-in forms refuse these under the field; so does Check balance.
  it.each([
    ['1.005', /at most 2 decimal places/],
    ['100000000001', /cannot exceed/],
    ['99999999999999', /cannot exceed/],
    ['-100000000001', /cannot exceed/],
  ])('B162: %s is refused with the reason, and Save is off', async (typed, reason) => {
    const seed = await seedAccounts();
    const {result} = await renderHookInApp(() => useReconcile(seed.bank));
    await waitFor(() => expect(result.current.account).not.toBeNull());
    await act(async () => result.current.setBalance(typed));
    expect(result.current.amountError).toMatch(reason);
    expect(result.current.isValid).toBe(false);
  });

  it('B162: nothing, zero and a balance below zero are still fine', async () => {
    const seed = await seedAccounts();
    const {result} = await renderHookInApp(() => useReconcile(seed.bank));
    await waitFor(() => expect(result.current.account).not.toBeNull());
    for (const typed of ['0', '-250.5', '4900']) {
      await act(async () => result.current.setBalance(typed));
      expect(result.current.amountError).toBeUndefined();
      expect(result.current.isValid).toBe(true);
    }
  });

  // B161: a check that says the card owes you is stored above zero and opens as "-300".
  it('B161: a card check in credit opens in a field that takes its minus', async () => {
    const seed = await seedAccounts();
    const {id} = await checkpoints.acceptCheckpoint(seed.userId, {
      accountId: seed.card,
      balance: 300,
      date: todayIsoDay(),
      note: '',
    });
    const {result} = await renderHookInApp(() => useReconcile(seed.card, id));
    await waitFor(() => expect(result.current.balance).toBe('-300'));
    expect(result.current.signedField).toBe(true);
    expect(result.current.fieldReady).toBe(true);
    expect(result.current.value).toBe(300);
  });

  it('B161: an ordinary card check, and a new one, stay unsigned', async () => {
    const seed = await seedAccounts();
    const {id} = await checkpoints.acceptCheckpoint(seed.userId, {
      accountId: seed.card,
      balance: -1500,
      date: todayIsoDay(),
      note: '',
    });
    const edited = await renderHookInApp(() => useReconcile(seed.card, id));
    await waitFor(() => expect(edited.result.current.fieldReady).toBe(true));
    expect(edited.result.current.signedField).toBe(false);
    const fresh = await renderHookInApp(() => useReconcile(seed.card));
    await waitFor(() => expect(fresh.result.current.fieldReady).toBe(true));
    expect(fresh.result.current.signedField).toBe(false);
  });
});
