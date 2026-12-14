/**
 * QA (logic layer): the one Move form (board a-move; build brief: account ↔
 * account is a transfer, account → person a lend through the account,
 * person → account a borrow through it, person ↔ person refused; Repeat only
 * between two accounts). Every pair, same end, closed ends, amount bounds,
 * Repeat, and that a move changes no net worth, Spent or Money in (F1).
 * Real LokiJS database, the real hook.
 */
import {act, waitFor} from '@testing-library/react-native';
import {setAccountArchived} from '../../src/data/services/accountService';
import {getAllDebtsByUserId} from '../../src/data/services/debtService';
import {createPerson} from '../../src/data/services/debtorService';
import {getRules} from '../../src/data/services/recurringService';
import {getNetWorth} from '../../src/data/services/netWorthService';
import {getDayRangeSummary} from '../../src/data/services/periodSummaryService';
import {createTransfer, TransferRuleError} from '../../src/data/services/transferService';
import {useTransferForm, type TransferStart} from '../../src/features/accounts/hooks/useTransferForm';
import {database} from '../../src/data/database/database';
import {shiftIsoDay, todayIsoDay} from '../../src/domain/dates';
import {occurrence} from '../../src/domain/recurrence';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import {setEntitlement} from '../harness/mocks/entitlement';
import {resetDialogs} from '../harness/mocks/dialogs';
import {renderHookInApp} from '../harness/render';
import * as services from '../harness/services';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('../../src/pro/entitlementStore', () => require('../harness/mocks/entitlement').entitlementStoreMock());
jest.mock('../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../src/ui/context/DialogContext', () => require('../harness/mocks/dialogs').dialogContextMock());
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../harness/mocks/focusEffect'),
}));

let seed: AccountsSeed;
let riya: string;
let maa: string;
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0 (default), bank 5,000, card owing 1,500, fund 9,000
  riya = await services.createDebtor('Riya', seed.userId, 'user', 'Friends', '#222222');
  maa = await services.createDebtor('Maa', seed.userId, 'user', 'Family', '#333333');
  resetDialogs();
  setEntitlement({state: 'subscribed'});
});
afterEach(() => setEntitlement());

type Form = ReturnType<typeof useTransferForm>;
const open = async (start: TransferStart, transferId?: string) => {
  const hook = await renderHookInApp(() => useTransferForm(transferId, start));
  await waitFor(() => expect(hook.result.current.from).toBeDefined());
  return hook;
};
const step = async (hook: {result: {current: Form}}, change: (form: Form) => unknown) => {
  await act(async () => change(hook.result.current));
};

/** Net worth, Spent and Money in, today and over the month so far. */
const figures = async () => {
  const today = todayIsoDay();
  const [worth, summary] = await Promise.all([
    getNetWorth(seed.userId, today),
    getDayRangeSummary(seed.userId, shiftIsoDay(today, -40), today),
  ]);
  return {net: worth.total, spent: summary.spent, received: summary.received};
};
const transfers = () => database.get('transfers').query().unsafeFetchRaw();

describe('MOVE-PAIR: every pair of ends', () => {
  it('MV-1 account → account is a transfer; nothing crosses the line', async () => {
    const before = await figures();
    const form = await open({fromAccountId: seed.bank, toAccountId: seed.card});
    await step(form, f => f.setAmount('700'));
    expect(form.result.current.isValid).toBe(true);
    await step(form, f => f.save());
    expect(await transfers()).toHaveLength(1);
    expect(await figures()).toEqual(before);
    const worth = await getNetWorth(seed.userId, todayIsoDay());
    expect(worth.accounts.find(a => a.accountId === seed.bank)?.balance).toBe(4300);
    expect(worth.accounts.find(a => a.accountId === seed.card)?.balance).toBe(-800);
  });

  it('MV-2 account → person is a lend through the account', async () => {
    const before = await figures();
    const form = await open({fromAccountId: seed.bank, toDebtorId: riya});
    await step(form, f => f.setAmount('2000'));
    await step(form, f => f.save());
    expect(await getAllDebtsByUserId(seed.userId)).toEqual([
      expect.objectContaining({type: 'Lend', amount: 2000, debtorId: riya, accountId: seed.bank}),
    ]);
    expect(await figures()).toEqual(before);
  });

  it('MV-3 person → account is a borrow through the account', async () => {
    const before = await figures();
    const form = await open({fromDebtorId: maa, toAccountId: seed.cash});
    await step(form, f => f.setAmount('1500'));
    await step(form, f => f.save());
    expect(await getAllDebtsByUserId(seed.userId)).toEqual([
      expect.objectContaining({type: 'Borrow', amount: 1500, debtorId: maa, accountId: seed.cash}),
    ]);
    expect(await figures()).toEqual(before);
  });

  it('MV-4 person → person is refused, and nothing is written', async () => {
    const form = await open({fromDebtorId: riya, toDebtorId: maa});
    await step(form, f => f.setAmount('100'));
    expect(form.result.current.twoPeople).toBe(true);
    expect(form.result.current.isValid).toBe(false);
    await step(form, f => f.save());
    expect(await getAllDebtsByUserId(seed.userId)).toEqual([]);
  });

  it('MV-5 the same account at both ends is refused (form and service)', async () => {
    const form = await open({fromAccountId: seed.bank, toAccountId: seed.bank});
    await step(form, f => f.setAmount('100'));
    expect(form.result.current.sameEnd).toBe(true);
    expect(form.result.current.isValid).toBe(false);
    await expect(
      createTransfer(seed.userId, {
        fromAccountId: seed.bank,
        toAccountId: seed.bank,
        amount: 1,
        date: todayIsoDay(),
        note: '',
      }),
    ).rejects.toMatchObject({rule: 'sameAccount'});
  });

  it('MV-6 a closed account is not offered as an end, and the service refuses it', async () => {
    await setAccountArchived(seed.bank, true);
    // Opened on a closed account, the end is not found: the form cannot save.
    const closed = await renderHookInApp(() =>
      useTransferForm(undefined, {fromAccountId: seed.bank, toAccountId: seed.cash}),
    );
    await waitFor(() => expect(closed.result.current.to).toBeDefined());
    await step(closed, f => f.setAmount('10'));
    expect(closed.result.current.from).toBeUndefined();
    expect(closed.result.current.isValid).toBe(false);
    await expect(
      createTransfer(seed.userId, {
        fromAccountId: seed.bank,
        toAccountId: seed.cash,
        amount: 1,
        date: todayIsoDay(),
        note: '',
      }),
    ).rejects.toBeInstanceOf(TransferRuleError);
  });
});

describe('MOVE-AMT: amount bounds', () => {
  it.each(['0', '-5', 'abc', '', '0.001', '100000000000000'])('MV-7 "%s" cannot be saved', async typed => {
    const form = await open({fromAccountId: seed.bank, toAccountId: seed.cash});
    await step(form, f => f.setAmount(typed));
    expect(form.result.current.isValid).toBe(false);
    await step(form, f => f.save());
    expect(await transfers()).toHaveLength(0);
  });

  it.each(['0.01', '1', '99999.99'])('MV-8 "%s" is saved as typed', async typed => {
    const form = await open({fromAccountId: seed.bank, toAccountId: seed.cash});
    await step(form, f => f.setAmount(typed));
    expect(form.result.current.isValid).toBe(true);
    await step(form, f => f.save());
    expect((await transfers()).map((t: {amount: number}) => t.amount)).toEqual([Number(typed)]);
  });
});

describe('MOVE-REP: Repeat on a move', () => {
  it('MV-9 account → account, monthly: one move now, made by a rule from its day, next one next month', async () => {
    const form = await open({fromAccountId: seed.bank, toAccountId: seed.card});
    expect(form.result.current.canRepeat).toBe(true);
    await step(form, f => f.setAmount('500'));
    await step(form, f => f.setRepeat('monthly'));
    await step(form, f => f.save());
    expect(await transfers()).toHaveLength(1);
    const rules = await getRules(seed.userId);
    expect(rules).toEqual([
      expect.objectContaining({
        target: 'transfer',
        accountId: seed.bank,
        toAccountId: seed.card,
        amount: 500,
        cadence: 'monthly',
      }),
    ]);
    // The move saved now is the rule's first occurrence (linked to it), as Add Spent with Repeat.
    expect(rules[0]?.startDate).toBe(todayIsoDay());
    expect((rules[0]?.nextRun ?? '') > todayIsoDay()).toBe(true);
    expect((await transfers()).map((t: {recurring_id: string | null}) => t.recurring_id)).toEqual([rules[0]?.id]);
  });

  it('MV-10 a move with a person cannot repeat, even if Repeat was set before the end changed', async () => {
    const form = await open({fromAccountId: seed.bank, toDebtorId: riya});
    expect(form.result.current.canRepeat).toBe(false);
    await step(form, f => f.setRepeat('monthly'));
    await step(form, f => f.setAmount('100'));
    await step(form, f => f.save());
    expect(await getRules(seed.userId)).toEqual([]);
  });

  it('DEBT-5 a move from a person, or with a person added on the owed form, offers no Repeat and writes no rule', async () => {
    const back = await open({fromDebtorId: riya, toAccountId: seed.bank});
    expect(back.result.current.canRepeat).toBe(false);
    await step(back, f => f.setRepeat('monthly'));
    await step(back, f => f.setAmount('100'));
    await step(back, f => f.save());
    // A person added with Pro is a debtor too (owner decision 1).
    const ravi = await createPerson(seed.userId, {title: 'Ravi', type: 'Friends', icon: 'user', color: ''});
    for (const start of [
      {fromAccountId: seed.bank, toDebtorId: ravi},
      {fromDebtorId: ravi, toAccountId: seed.cash},
    ]) {
      const form = await open(start);
      expect(form.result.current.canRepeat).toBe(false);
    }
    expect(await getRules(seed.userId)).toEqual([]);
    expect((await getAllDebtsByUserId(seed.userId)).map(d => [d.amount, d.type, d.accountId])).toEqual([
      [100, 'Borrow', seed.bank],
    ]);
  });

  it('M7 two taps on Save in one frame write one lend', async () => {
    const form = await open({fromAccountId: seed.bank, toDebtorId: riya});
    await step(form, f => f.setAmount('250'));
    await act(async () => {
      await Promise.all([form.result.current.save(), form.result.current.save()]);
    });
    expect((await getAllDebtsByUserId(seed.userId)).map(d => [d.amount, d.type])).toEqual([[250, 'Lend']]);
  });

  it('MOVE-1 a back-dated monthly move: the months between it and today are made, as Add Spent does', async () => {
    // A card bill paid 70 days ago, set to repeat monthly. Two monthly bills fall between then and today.
    const day = shiftIsoDay(todayIsoDay(), -70);
    const form = await open({fromAccountId: seed.bank, toAccountId: seed.card});
    await step(form, f => f.setAmount('500'));
    await step(form, f => f.setPickerDate(`${day}T09:00:00`));
    await step(form, f => f.setRepeat('monthly'));
    await step(form, f => f.save());
    const [rule] = await getRules(seed.userId);
    const made = (await transfers()) as Array<{date: string; amount: number; recurring_id: string | null}>;
    // The move itself and the two monthly bills since, each once, each linked to the rule; the next one after today.
    const monthly = {cadence: 'monthly' as const, interval: 1, startDate: day, endDate: null};
    expect(made.map(m => m.date).sort()).toEqual([0, 1, 2].map(index => occurrence(monthly, index)));
    expect(made.every(m => m.recurring_id === rule?.id && m.amount === 500)).toBe(true);
    expect((rule?.nextRun ?? '') > todayIsoDay()).toBe(true);
  });

  it('MV-11 without Pro there is no Repeat', async () => {
    setEntitlement();
    const form = await open({fromAccountId: seed.bank, toAccountId: seed.card});
    expect(form.result.current.canRepeat).toBe(false);
  });
});

describe('MOVE-EDIT: editing a move', () => {
  it('MV-12 an edit saves amount, day, ends and note; still a move', async () => {
    const id = await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.card,
      amount: 100,
      date: shiftIsoDay(todayIsoDay(), -1),
      note: 'card bill',
    });
    const before = await figures();
    const form = await open({}, id);
    await waitFor(() => expect(form.result.current.amount).toBe('100'));
    await step(form, f => f.setAmount('250'));
    await step(form, f => f.setNote('card bill Nov'));
    await step(form, f => f.save());
    expect((await transfers())[0]).toMatchObject({amount: 250, note: 'card bill Nov', from_account_id: seed.bank});
    expect(await figures()).toEqual(before);
  });
});
