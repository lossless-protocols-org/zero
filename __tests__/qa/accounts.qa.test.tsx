/**
 * QA (logic layer): accounts and counts (references/qa/QA_BRIEF.md). The Add account
 * form in every combination, edit, priced locked, close / reopen, delete
 * refused when named, the default account's rules; Check balance and
 * Update value (Rule 3), two counts on one day, a count then a back-dated
 * entry, a starting count with a day, S7's last-count day. Real LokiJS
 * database, real services and hooks. Bugs are `it.failing('<ID> …')`
 * (references/qa/bugs/accounts-debts.md).
 */
import {act, waitFor} from '@testing-library/react-native';
import {
  AccountRuleError,
  createAccount,
  deleteAccount,
  getAccountById,
  isAccountNamed,
  setAccountArchived,
  setDefaultAccount,
  updateAccount,
} from '../../src/data/services/accountService';
import {acceptCheckpoint, deleteCheckpoint, previewCheckpoint} from '../../src/data/services/checkpointService';
import {createTransfer, TransferRuleError} from '../../src/data/services/transferService';
import {createDebt, DebtAccountError} from '../../src/data/services/debtService';
import {createIncome} from '../../src/data/services/incomeService';
import {createRule} from '../../src/data/services/recurringService';
import {
  getAccountBalance,
  getAccountCounts,
  getAccountPeriod,
  getNetWorth,
} from '../../src/data/services/netWorthService';
import {useAccountForm} from '../../src/features/accounts/hooks/useAccountForm';
import {useReconcile} from '../../src/features/accounts/hooks/useReconcile';
import {headingOf} from '../../src/ui/accountWords';
import {defaultIncomeCategoryId} from '../../src/data/database/defaultIncomeCategory';
import {canPayFrom, isPricedType, sideOfType, type AccountSide} from '../../src/domain/accounts';
import {todayIsoDay} from '../../src/domain/dates';
import type {IsoDay} from '../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import {setEntitlement} from '../harness/mocks/entitlement';
import {resetDialogs} from '../harness/mocks/dialogs';
import {renderHookInApp} from '../harness/render';
import {oracleBalance, readOracle} from '../harness/positionsOracle';
import * as services from '../harness/services';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('../../src/pro/entitlementStore', () => require('../harness/mocks/entitlement').entitlementStoreMock());
jest.mock('../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../src/ui/context/DialogContext', () => require('../harness/mocks/dialogs').dialogContextMock());
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../harness/mocks/focusEffect'),
}));

const D = (day: string) => day as IsoDay; // test days are written YYYY-MM-DD
let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0 (default), bank 5,000, card owing 1,500, fund 9,000
  resetDialogs();
  setEntitlement({state: 'subscribed'});
});
afterEach(() => {
  setEntitlement();
  jest.restoreAllMocks();
});

const byName = async (name: string) => {
  const worth = await getNetWorth(seed.userId, todayIsoDay());
  const found = worth.accounts.find(a => a.name === name);
  if (!found) {
    throw new Error(`no account ${name}`);
  }
  return (await getAccountById(found.accountId)) ?? undefined;
};

type Form = ReturnType<typeof useAccountForm>;
const openForm = async (accountId?: string, side: AccountSide = 'held') => {
  const hook = await renderHookInApp(() => useAccountForm(accountId, side));
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  if (accountId) {
    await waitFor(() => expect(hook.result.current.name).not.toBe(''));
  }
  return hook;
};
const step = async (hook: {result: {current: Form}}, change: (form: Form) => unknown) => {
  await act(async () => change(hook.result.current));
};

describe('ACC-FORM: the Add account form, every combination (build brief mapping)', () => {
  const sides: AccountSide[] = ['held', 'owed'];
  const headings = ['accounts.typeBank', 'Cash', 'Wallet', 'Savings'];
  const cases = sides.flatMap(side =>
    [true, false].flatMap(priced =>
      [true, false].flatMap(paysWith => headings.map(heading => ({side, priced, paysWith, heading}))),
    ),
  );

  it.each(cases)(
    '$side priced=$priced paysWith=$paysWith under "$heading"',
    async ({side, priced, paysWith, heading}) => {
      const form = await openForm(undefined, side);
      const name = `A ${side} ${priced} ${paysWith} ${heading}`.slice(0, 25);
      await step(form, f => f.setName(name));
      // The heading first: a preset heading sets both switches (A11); the owner's own choice comes after.
      await step(form, f => f.setHeading(heading));
      await step(form, f => f.setPriced(priced));
      await step(form, f => f.setPaysWith(paysWith));
      await step(form, f => f.save());
      const saved = await byName(name);
      expect(saved).toBeDefined();
      if (!saved) {
        return;
      }
      // Nothing owed is priced; priced is never paid with.
      const expectPriced = side === 'held' && priced;
      const expectPays = expectPriced ? false : paysWith;
      expect(sideOfType(saved.type)).toBe(side);
      expect(isPricedType(saved.type)).toBe(expectPriced);
      expect(canPayFrom(saved.type)).toBe(expectPays);
      if (side === 'held' && !expectPriced && expectPays) {
        expect(saved.type).toBe(heading === 'Cash' ? 'cash' : heading === 'Wallet' ? 'wallet' : 'bank');
      }
      // The heading it is listed under is the one picked (a preset word is stored as no word of its own).
      // The mocked t returns the key; headingOf only calls t(key), so an identity function is a TFunction here.
      const identity = ((key: string) => key) as unknown as Parameters<typeof headingOf>[1];
      expect(headingOf(saved, identity)).toBe(heading);
      expect(saved.openingBalance).toBe(0);
      expect(saved.openingDate).toBeNull();
    },
  );

  it.each([
    {side: 'held' as const, way: 'iOwe' as const, typed: '2500.50', expected: 2500.5},
    {side: 'held' as const, way: 'iOwe' as const, typed: '-300', expected: -300},
    {side: 'owed' as const, way: 'iOwe' as const, typed: '1200', expected: -1200},
    {side: 'owed' as const, way: 'owedToMe' as const, typed: '1200', expected: 1200},
  ])('ACC-FORM-BAL $side $way "$typed" with and without As of', async ({side, way, typed, expected}) => {
    for (const asOf of [null, '2026-10-10']) {
      const form = await openForm(undefined, side);
      const name = `Bal ${side} ${way} ${typed} ${asOf ?? 'none'}`.slice(0, 25);
      await step(form, f => f.setName(name));
      await step(form, f => f.setHasBalance(true));
      await step(form, f => f.setOwedWay(way));
      await step(form, f => f.setBalance(typed));
      if (asOf) {
        await step(form, f => f.setAsOf(asOf));
      }
      await step(form, f => f.save());
      const saved = await byName(name);
      expect(saved?.openingBalance).toBe(expected);
      // A new account with a balance always carries a day: today unless picked (thesis Rule 3 needs it).
      expect(saved?.openingDate).toBe(asOf ?? todayIsoDay());
      // On the As of day the balance is what was typed (Rule 3: a standing count holds on its day).
      if (saved) {
        const balance = await getAccountBalance(seed.userId, saved.id, saved.openingDate ?? todayIsoDay());
        expect(balance.balance).toBe(expected);
      }
    }
  });

  it('ACC-FORM-NAME a second account named like the first (any case, spaces) is refused', async () => {
    const form = await openForm();
    await step(form, f => f.setName('  hdfc '));
    await step(form, f => f.save());
    const worth = await getNetWorth(seed.userId, todayIsoDay());
    expect(worth.accounts.filter(a => a.name.toLowerCase().trim() === 'hdfc')).toHaveLength(1);
  });

  it('ACC-FORM-NAME a closed account still holds its name', async () => {
    await setAccountArchived(seed.bank, true);
    await expect(
      createAccount(seed.userId, {
        name: 'HDFC',
        type: 'bank',
        openingBalance: 0,
        openingDate: null,
        icon: '',
        color: '',
      }),
    ).rejects.toMatchObject({rule: 'nameTaken'});
  });
});

describe('ACC-EDIT: editing an account', () => {
  it('ACC-EDIT-1 every field the form shows is saved: name, heading, balance, As of', async () => {
    const form = await openForm(seed.bank);
    await step(form, f => f.setName('HDFC Savings'));
    await step(form, f => f.setHeading('Savings'));
    await step(form, f => f.setHasBalance(true));
    await step(form, f => f.setBalance('6000'));
    await step(form, f => f.setAsOf('2026-10-01'));
    await step(form, f => f.save());
    expect(await getAccountById(seed.bank)).toMatchObject({
      name: 'HDFC Savings',
      kind: 'Savings',
      openingBalance: 6000,
      openingDate: '2026-10-01',
      type: 'bank',
    });
  });

  it('ACC-EDIT-2 priced is locked on edit: switching it does nothing (thesis P7)', async () => {
    const form = await openForm(seed.fund);
    expect(form.result.current.pricedLocked).toBe(true);
    await step(form, f => f.setPriced(false));
    await step(form, f => f.setHeading('Shares'));
    await step(form, f => f.save());
    expect((await getAccountById(seed.fund))?.type).toBe('investment');
    const bankForm = await openForm(seed.bank);
    await step(bankForm, f => f.setPriced(true));
    await step(bankForm, f => f.save());
    expect((await getAccountById(seed.bank))?.type).toBe('bank');
  });

  it('ACC-EDIT-3 a priced account cannot be made owed', async () => {
    const form = await openForm(seed.fund);
    expect(form.result.current.sideLocked).toBe(true);
    await step(form, f => f.setSide('owed'));
    expect(form.result.current.side).toBe('held');
  });

  it('ACC-1 changing a card from Owed to Held keeps its balance (Result 3: the mark changes no balance)', async () => {
    // The card owes 1,500 (opening −1,500, from the start). Mark it Held, change nothing else.
    const before = (await getNetWorth(seed.userId, todayIsoDay())).total;
    const form = await openForm(seed.card);
    await step(form, f => f.setSide('held'));
    await step(form, f => f.save());
    expect((await getAccountById(seed.card))?.openingBalance).toBe(-1500);
    expect((await getNetWorth(seed.userId, todayIsoDay())).total).toBe(before);
  });

  it('ACC-1 changing an overdrawn held account to Owed keeps its balance', async () => {
    await updateAccount(seed.bank, {openingBalance: -200});
    const form = await openForm(seed.bank);
    await step(form, f => f.setSide('owed'));
    await step(form, f => f.save());
    expect((await getAccountById(seed.bank))?.openingBalance).toBe(-200);
  });

  it('ACC-EDIT-4 changing a bank (balance above zero) to Owed keeps its balance', async () => {
    const form = await openForm(seed.bank);
    await step(form, f => f.setSide('owed'));
    await step(form, f => f.save());
    expect(await getAccountById(seed.bank)).toMatchObject({openingBalance: 5000, type: 'card'});
  });

  it('ACC-EDIT-5 turning the starting balance off clears it and its day', async () => {
    await updateAccount(seed.bank, {openingDate: '2026-10-01'});
    const form = await openForm(seed.bank);
    await step(form, f => f.setHasBalance(false));
    await step(form, f => f.save());
    expect(await getAccountById(seed.bank)).toMatchObject({openingBalance: 0, openingDate: null});
  });

  it('ACC-EDIT-6 the default account stays held and paid with', async () => {
    const form = await openForm(seed.cash);
    expect(form.result.current.sideLocked).toBe(true);
    expect(form.result.current.paysLocked).toBe(true);
  });
});

describe('ACC-CLOSE: close, reopen, delete', () => {
  it('ACC-CLOSE-1 a closed account keeps its money in net worth and takes no new entry', async () => {
    const before = (await getNetWorth(seed.userId, todayIsoDay())).total;
    await setAccountArchived(seed.bank, true);
    expect((await getNetWorth(seed.userId, todayIsoDay())).total).toBe(before);
    await expect(
      createTransfer(seed.userId, {
        fromAccountId: seed.bank,
        toAccountId: seed.cash,
        amount: 1,
        date: D('2026-10-01'),
        note: '',
      }),
    ).rejects.toBeInstanceOf(TransferRuleError);
    const ravi = await services.createDebtor('Ravi', seed.userId, null, 'Friends', null);
    await expect(
      createDebt(seed.userId, 1, '', ravi, '2026-10-01T10:00:00', 'Lend', {accountId: seed.bank}),
    ).rejects.toBeInstanceOf(DebtAccountError);
    await expect(
      services.createExpense(seed.userId, 'Tea', 10, '', seed.snacks, '2026-10-01T10:00:00', {accountId: seed.bank}),
    ).rejects.toThrow();
    await setAccountArchived(seed.bank, false);
    await createTransfer(seed.userId, {
      fromAccountId: seed.bank,
      toAccountId: seed.cash,
      amount: 1,
      date: D('2026-10-01'),
      note: '',
    });
  });

  it('ACC-CLOSE-2 the default account can be neither closed nor deleted', async () => {
    await expect(setAccountArchived(seed.cash, true)).rejects.toMatchObject({rule: 'defaultCannotBeArchived'});
    await expect(deleteAccount(seed.cash)).rejects.toMatchObject({rule: 'defaultCannotBeDeleted'});
  });

  it('ACC-CLOSE-3 an account nothing names can be deleted', async () => {
    const id = await createAccount(seed.userId, {
      name: 'Spare',
      type: 'bank',
      openingBalance: 0,
      openingDate: null,
      icon: '',
      color: '',
    });
    expect(await isAccountNamed(id)).toBe(false);
    await deleteAccount(id);
    expect(await getAccountById(id)).toBeNull();
  });

  const namers: Array<[string, (id: string) => Promise<unknown>]> = [
    [
      'an expense',
      id => services.createExpense(seed.userId, 'Tea', 10, '', seed.snacks, '2026-10-01T10:00:00', {accountId: id}),
    ],
    [
      'money in',
      id =>
        createIncome(seed.userId, {
          categoryId: defaultIncomeCategoryId(seed.userId),
          amount: 5,
          date: D('2026-10-01'),
          note: '',
          accountId: id,
        }),
    ],
    [
      'a move out',
      id =>
        createTransfer(seed.userId, {
          fromAccountId: id,
          toAccountId: seed.cash,
          amount: 5,
          date: D('2026-10-01'),
          note: '',
        }),
    ],
    [
      'a move in',
      id =>
        createTransfer(seed.userId, {
          fromAccountId: seed.cash,
          toAccountId: id,
          amount: 5,
          date: D('2026-10-01'),
          note: '',
        }),
    ],
    [
      'a lend',
      async id => {
        const ravi = await services.createDebtor('Ravi', seed.userId, null, 'Friends', null);
        return createDebt(seed.userId, 5, '', ravi, '2026-10-01T10:00:00', 'Lend', {accountId: id});
      },
    ],
    ['a count', id => acceptCheckpoint(seed.userId, {accountId: id, balance: 3, date: D('2026-10-01'), note: ''})],
    [
      'a plan (rule)',
      id =>
        createRule(
          seed.userId,
          {
            target: 'transfer',
            title: 'Save',
            categoryId: '',
            accountId: seed.cash,
            toAccountId: id,
            amount: 100,
            cadence: 'monthly',
            interval: 1,
            startDate: D('2026-12-01'),
            endDate: null,
            remindDaysBefore: null,
          },
          todayIsoDay(),
        ),
    ],
  ];
  it.each(namers)('ACC-CLOSE-4 delete is refused when %s names the account (P7)', async (_what, name) => {
    const id = await createAccount(seed.userId, {
      name: 'Named',
      type: 'bank',
      openingBalance: 0,
      openingDate: null,
      icon: '',
      color: '',
    });
    await name(id);
    await expect(deleteAccount(id)).rejects.toMatchObject({rule: 'inUse'});
    expect(await getAccountById(id)).not.toBeNull();
  });
});

describe('ACC-DEF: the default account', () => {
  it('ACC-DEF-1 a closed account cannot be made the default', async () => {
    await setAccountArchived(seed.bank, true);
    await expect(setDefaultAccount(seed.bank)).rejects.toBeInstanceOf(AccountRuleError);
  });

  it('ACC-DEF-2 making a bank the default moves the mark, one default at a time', async () => {
    await setDefaultAccount(seed.bank);
    const worth = await getNetWorth(seed.userId, todayIsoDay());
    expect(worth.accounts.filter(a => a.isDefault).map(a => a.accountId)).toEqual([seed.bank]);
    const id = await services.createExpense(seed.userId, 'Tea', 10, '', seed.snacks, '2026-10-01T10:00:00');
    expect((await services.getExpenseById(id))?.accountId).toBe(seed.bank);
  });

  // The form says "The default account takes every entry that names none: it stays held and paid
  // with" (useAccountForm), yet "Make default" is offered on any open account.
  it.each([
    ['the card', 'card'],
    ['the priced fund', 'fund'],
  ] as const)(
    'ACC-2 %s cannot be made the default (an entry with no account would be paid from it)',
    async (_n, key) => {
      const form = await openForm(seed[key]);
      await step(form, f => f.makeDefault());
      const worth = await getNetWorth(seed.userId, todayIsoDay());
      expect(worth.accounts.find(a => a.isDefault)?.accountId).toBe(seed.cash);
    },
  );
});

describe('ACC-COUNT: Check balance and Update value (Rule 3)', () => {
  it('ACC-COUNT-1 a gap on a bank is Unexplained, on its day, and the balance is the count', async () => {
    expect(await previewCheckpoint(seed.userId, seed.bank, 4850, D('2026-10-10'))).toEqual({derived: 5000, gap: -150});
    const {gap} = await acceptCheckpoint(seed.userId, {
      accountId: seed.bank,
      balance: 4850,
      date: D('2026-10-10'),
      note: '',
    });
    expect(gap).toBe(-150);
    expect((await getAccountBalance(seed.userId, seed.bank, D('2026-10-10'))).balance).toBe(4850);
    const period = await getAccountPeriod(seed.userId, seed.bank, D('2026-09-30'), D('2026-10-31'));
    expect(period).toMatchObject({adjustments: -150, revaluations: 0, grossAdjustments: 150});
  });

  it('ACC-COUNT-2 a gap on a priced account is Value change, never Unexplained', async () => {
    await acceptCheckpoint(seed.userId, {accountId: seed.fund, balance: 9242, date: D('2026-10-10'), note: ''});
    const period = await getAccountPeriod(seed.userId, seed.fund, D('2026-09-30'), D('2026-10-31'));
    expect(period).toMatchObject({revaluations: 242, adjustments: 0, grossAdjustments: 0});
  });

  it('ACC-COUNT-3 a count of an owed account is typed as the statement prints it', async () => {
    const hook = await renderHookInApp(() => useReconcile(seed.card));
    await waitFor(() => expect(hook.result.current.account).not.toBeNull());
    await act(async () => hook.result.current.setBalance('1200'));
    expect(hook.result.current.value).toBe(-1200);
    await waitFor(() => expect(hook.result.current.preview).toEqual({derived: -1500, gap: 300, madeOnItsDay: true}));
  });

  it('ACC-COUNT-4 two counts on one day a moment apart: the later stands, the earlier has no gap', async () => {
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4000, date: D('2026-10-10'), note: ''});
    await new Promise(resolve => setTimeout(resolve, 5));
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4500, date: D('2026-10-10'), note: ''});
    expect((await getAccountBalance(seed.userId, seed.bank, D('2026-10-10'))).balance).toBe(4500);
    const counts = await getAccountCounts(seed.userId, seed.bank);
    expect(counts.map(c => [c.balance, c.gap])).toEqual([[4500, -500]]);
  });

  it('ACC-3 two counts saved in the same millisecond: the one made last stands (R9, "Count")', async () => {
    // Pin the clock: WatermelonDB stamps created_at from Date.now(); the order is then left to random ids.
    jest.spyOn(Date, 'now').mockReturnValue(1_790_000_000_000);
    const wrong: string[] = [];
    for (let i = 1; i <= 20; i += 1) {
      const day = D(`2026-09-${String(i).padStart(2, '0')}`);
      await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 100, date: day, note: ''});
      await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 200, date: day, note: ''});
      if ((await getAccountBalance(seed.userId, seed.bank, day)).balance !== 200) {
        wrong.push(day);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('ACC-COUNT-5 a count then a back-dated entry: the count still holds, its gap takes the entry (F3)', async () => {
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: D('2026-10-10'), note: ''});
    const worthBefore = (await getNetWorth(seed.userId, D('2026-10-10'))).total;
    await services.createExpense(seed.userId, 'Forgotten', 300, '', seed.snacks, '2026-10-05T10:00:00', {
      accountId: seed.bank,
    });
    expect((await getAccountBalance(seed.userId, seed.bank, D('2026-10-10'))).balance).toBe(5000);
    expect((await getAccountBalance(seed.userId, seed.bank, D('2026-10-05'))).balance).toBe(4700);
    expect((await getAccountCounts(seed.userId, seed.bank))[0]?.gap).toBe(300);
    expect((await getNetWorth(seed.userId, D('2026-10-10'))).total).toBe(worthBefore);
    const period = await getAccountPeriod(seed.userId, seed.bank, D('2026-09-30'), D('2026-10-31'));
    expect(period).toMatchObject({spent: 300, adjustments: 300});
  });

  it('ACC-COUNT-6 a starting count with a day: entries before it shift Opening, the day still holds the count', async () => {
    const id = await createAccount(seed.userId, {
      name: 'Kotak',
      type: 'bank',
      openingBalance: 10_000,
      openingDate: '2026-10-10',
      icon: '',
      color: '',
    });
    await services.createExpense(seed.userId, 'Before', 1000, '', seed.snacks, '2026-10-05T10:00:00', {accountId: id});
    await services.createExpense(seed.userId, 'After', 400, '', seed.snacks, '2026-10-15T10:00:00', {accountId: id});
    const at = async (day: string) => (await getAccountBalance(seed.userId, id, D(day))).balance;
    expect([await at('2026-10-01'), await at('2026-10-05'), await at('2026-10-10'), await at('2026-10-15')]).toEqual([
      11_000, 10_000, 10_000, 9_600,
    ]);
    const since = await getAccountPeriod(seed.userId, id, null, D('2026-10-31'));
    expect(since).toMatchObject({opening: 11_000, spent: 1400, end: 9600});
    const oracle = await readOracle();
    const raw = oracle.accounts.find(a => a['id'] === id);
    expect(raw && oracleBalance(oracle, raw, '2026-10-31')).toBe(96_000_000);
  });

  it('ACC-4 a count dated before the starting count does not unseat it: on the As of day the balance is the starting count', async () => {
    // Kotak: "has a balance already" 10,000 as of 10 Oct. A Check balance dated 1 Oct finds 8,000.
    const id = await createAccount(seed.userId, {
      name: 'Kotak',
      type: 'bank',
      openingBalance: 10_000,
      openingDate: '2026-10-10',
      icon: '',
      color: '',
    });
    await acceptCheckpoint(seed.userId, {accountId: id, balance: 8000, date: D('2026-10-01'), note: ''});
    // Rule 3: "on the day of every standing count, the balance equals what the owner counted".
    expect((await getAccountBalance(seed.userId, id, D('2026-10-10'))).balance).toBe(10_000);
  });

  it('ACC-5 S7: a priced account with a starting count As of a day shows that day as its last count', async () => {
    // Gold: "has a balance already" 50,000 as of 1 Oct, priced. No Check balance yet.
    const id = await createAccount(seed.userId, {
      name: 'Gold',
      type: 'investment',
      openingBalance: 50_000,
      openingDate: '2026-10-01',
      icon: '',
      color: '',
    });
    const worth = await getNetWorth(seed.userId, todayIsoDay());
    // Money and Net worth read anchorDate for the S7 line: null prints "never checked".
    expect(worth.accounts.find(a => a.accountId === id)?.anchorDate).toBe('2026-10-01');
  });

  it('ACC-COUNT-7 deleting a count gives the balance back to the entries', async () => {
    const {id} = await acceptCheckpoint(seed.userId, {
      accountId: seed.bank,
      balance: 1,
      date: D('2026-10-10'),
      note: '',
    });
    await deleteCheckpoint(id);
    expect((await getAccountBalance(seed.userId, seed.bank, D('2026-10-10'))).balance).toBe(5000);
  });
});
