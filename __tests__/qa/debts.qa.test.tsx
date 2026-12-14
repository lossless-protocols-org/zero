/**
 * QA (logic layer): people and the Debts tab (references/qa/QA_BRIEF.md). A person's
 * balance; settle up paid back / let go in both directions; over-settle
 * refused; delete a person refused when named, and rows with no account
 * under the G2 rule; the Debts tab's headings and parts (S5) adding up to
 * Owed, and Held − Owed = net worth; headings renamed across accounts and
 * people, presets; free (no account surface; downgrade and upgrade keep the
 * data). Real LokiJS database, real services and hooks.
 */
import {act, waitFor} from '@testing-library/react-native';
import en from '../../src/i18n/locales/en.json';
import {createAccount} from '../../src/data/services/accountService';
import * as debtService from '../../src/data/services/debtService';
import {createDebt, getAllDebtsByUserId} from '../../src/data/services/debtService';
import {
  createPerson,
  DebtorInUseError,
  deleteDebtorById,
  getAllDebtorsByUserId,
  getDebtorByDebtorId,
} from '../../src/data/services/debtorService';
import {settlePerson, SettleRuleError} from '../../src/data/services/settleService';
import {renameHeading} from '../../src/data/services/headingService';
import {acceptCheckpoint} from '../../src/data/services/checkpointService';
import {countKeptProData, removeProData} from '../../src/data/services/proDataService';
import {getAccountBalance, getNetWorth, getPersonBalances} from '../../src/data/services/netWorthService';
import {getDayRangeSummary} from '../../src/data/services/periodSummaryService';
import {defaultIncomeCategoryId} from '../../src/data/database/defaultIncomeCategory';
import {useDebts} from '../../src/features/money/screens/DebtsScreen/useDebts';
import {useSettleForm} from '../../src/features/money/hooks/useSettleForm';
import {useDebtForm} from '../../src/features/money/hooks/useDebtForm';
import {useDebtorForm} from '../../src/features/money/hooks/useDebtorForm';
import {useAccountForm} from '../../src/features/accounts/hooks/useAccountForm';
import {useTransferForm} from '../../src/features/accounts/hooks/useTransferForm';
import {getAllData} from '../../src/data/services/getService';
import {useNetWorth} from '../../src/ui/hooks/useNetWorth';
import {sideOfType} from '../../src/domain/accounts';
import {toMoneyUnits} from '../../src/domain/money';
import {todayIsoDay} from '../../src/domain/dates';
import type {IsoDay} from '../../src/domain/types';
import {seedAccounts, type AccountsSeed} from '../harness/accountsSeed';
import {setEntitlement} from '../harness/mocks/entitlement';
import {resetDialogs} from '../harness/mocks/dialogs';
import {setMockTranslations} from '../harness/mocks/reactI18next';
import {renderHookInApp} from '../harness/render';
import * as services from '../harness/services';
import {randomHistory} from './accountsQaKit';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('../../src/pro/entitlementStore', () => require('../harness/mocks/entitlement').entitlementStoreMock());
jest.mock('../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../src/ui/context/DialogContext', () => require('../harness/mocks/dialogs').dialogContextMock());
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../harness/mocks/focusEffect'),
}));

/** The app's English for the heading words, so presets read as the board reads them. */
const ENGLISH = {
  ...Object.fromEntries(Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text])),
};

const DAY = '2026-10-10' as IsoDay; // a fixed calendar day
const AT = `${DAY}T10:00:00`;
let seed: AccountsSeed;
let riya: string;
beforeEach(async () => {
  seed = await seedAccounts(); // cash 0 (default), bank 5,000, card owing 1,500, fund 9,000
  riya = await services.createDebtor('Riya', seed.userId, 'user', 'Friends', '#222222');
  resetDialogs();
  setEntitlement({state: 'subscribed'});
  setMockTranslations(ENGLISH);
});
afterEach(() => {
  setEntitlement();
  setMockTranslations({});
});

const today = () => todayIsoDay();
const personBalance = async (id: string) =>
  (await getPersonBalances(seed.userId, today())).find(p => p.debtorId === id)?.balance;
const balanceOf = async (accountId: string) => (await getAccountBalance(seed.userId, accountId, today())).balance;
const figures = async () => {
  const [worth, summary] = await Promise.all([
    getNetWorth(seed.userId, today()),
    getDayRangeSummary(seed.userId, '2026-09-30', today()),
  ]);
  return {net: worth.total, spent: summary.spent, received: summary.received};
};

describe('DEBT-PERSON: a person is an owed-side account', () => {
  it('DT-1 lends less borrows; above zero they owe you; net worth unchanged by either', async () => {
    const before = await figures();
    await createDebt(seed.userId, 2000, '', riya, AT, 'Lend', {accountId: seed.bank});
    await createDebt(seed.userId, 500, '', riya, AT, 'Borrow', {accountId: seed.cash});
    expect(await personBalance(riya)).toBe(1500);
    expect(await figures()).toEqual(before);
  });

  it('DT-2 a row with no account is a move through the default account (G2)', async () => {
    await createDebt(seed.userId, 800, '', riya, AT, 'Lend');
    expect(await personBalance(riya)).toBe(800);
    expect(await balanceOf(seed.cash)).toBe(-800);
  });
});

describe('DEBT-SETTLE: settle up, both ways, both directions', () => {
  const base = {date: `${today()}T09:00:00`, description: 'Settled up', title: 'Riya'};

  it('DT-3 they owe, paid me back into the bank: a move; person to zero', async () => {
    await createDebt(seed.userId, 2000, '', riya, AT, 'Lend', {accountId: seed.cash});
    const before = await figures();
    await settlePerson(seed.userId, {...base, debtorId: riya, amount: 2000, way: 'paidBack', accountId: seed.bank});
    expect(await personBalance(riya)).toBe(0);
    expect(await balanceOf(seed.bank)).toBe(7000);
    expect(await figures()).toEqual(before);
  });

  it('DT-4 I owe, I paid them from the bank: a move; person to zero', async () => {
    await createDebt(seed.userId, 1200, '', riya, AT, 'Borrow', {accountId: seed.cash});
    const before = await figures();
    await settlePerson(seed.userId, {...base, debtorId: riya, amount: 1200, way: 'paidBack', accountId: seed.bank});
    expect(await personBalance(riya)).toBe(0);
    expect(await balanceOf(seed.bank)).toBe(3800);
    expect(await figures()).toEqual(before);
  });

  it('DT-5 they owe, I let it go: Out under the category; net worth falls; default nets to nothing', async () => {
    await createDebt(seed.userId, 5000, '', riya, AT, 'Lend', {accountId: seed.bank});
    const before = await figures();
    const cashBefore = await balanceOf(seed.cash);
    await settlePerson(seed.userId, {...base, debtorId: riya, amount: 2000, way: 'letGo', categoryId: seed.snacks});
    expect(await personBalance(riya)).toBe(3000);
    expect(await balanceOf(seed.cash)).toBe(cashBefore);
    expect(await figures()).toEqual({net: before.net - 2000, spent: before.spent + 2000, received: before.received});
  });

  it('DT-6 I owe, they let it go: Money in under the category; net worth rises', async () => {
    await createDebt(seed.userId, 900, '', riya, AT, 'Borrow', {accountId: seed.bank});
    const before = await figures();
    await settlePerson(seed.userId, {
      ...base,
      debtorId: riya,
      amount: 900,
      way: 'letGo',
      categoryId: defaultIncomeCategoryId(seed.userId),
    });
    expect(await personBalance(riya)).toBe(0);
    expect(await figures()).toEqual({net: before.net + 900, spent: before.spent, received: before.received + 900});
  });

  it.each([
    ['more than stands', 2000.01, 'moreThanStands'],
    ['zero', 0, 'amountNotPositive'],
    ['below zero', -5, 'amountNotPositive'],
  ])('DT-7 settling %s is refused and writes nothing', async (_what, amount, rule) => {
    await createDebt(seed.userId, 2000, '', riya, AT, 'Lend', {accountId: seed.bank});
    await expect(
      settlePerson(seed.userId, {...base, debtorId: riya, amount, way: 'paidBack', accountId: seed.bank}),
    ).rejects.toMatchObject({rule});
    expect(await getAllDebtsByUserId(seed.userId)).toHaveLength(1);
  });

  it('DT-8 nothing to settle is refused', async () => {
    await expect(
      settlePerson(seed.userId, {...base, debtorId: riya, amount: 1, way: 'paidBack', accountId: seed.bank}),
    ).rejects.toBeInstanceOf(SettleRuleError);
  });

  it('DT-9 the settle form: starts at what stands, refuses more, saves through the chosen account', async () => {
    await createDebt(seed.userId, 750, '', riya, AT, 'Lend', {accountId: seed.bank});
    const hook = await renderHookInApp(() => useSettleForm({debtorId: riya}));
    await waitFor(() => expect(hook.result.current.amount).toBe('750'));
    expect(hook.result.current.theyOwe).toBe(true);
    await act(async () => hook.result.current.setAmount('751'));
    expect(hook.result.current.isValid).toBe(false);
    await act(async () => hook.result.current.setAmount('300'));
    expect(hook.result.current.personAfter).toBe(450);
    await act(async () => hook.result.current.save());
    expect(await personBalance(riya)).toBe(450);
    // The default account was chosen: the money came into Cash.
    expect(await balanceOf(seed.cash)).toBe(300);
  });

  it('DT-10 without Pro, a paid-back settle goes through the default account', async () => {
    setEntitlement();
    await createDebt(seed.userId, 400, '', riya, AT, 'Lend');
    const hook = await renderHookInApp(() => useSettleForm({debtorId: riya}));
    await waitFor(() => expect(hook.result.current.amount).toBe('400'));
    await act(async () => hook.result.current.save());
    expect(await personBalance(riya)).toBe(0);
    // Both rows store the default account, the lend and the settle (H1: every debt write names one).
    expect((await getAllDebtsByUserId(seed.userId)).map(d => d.accountId)).toEqual([seed.cash, seed.cash]);
  });
});

describe('DEBT-2: a person added with Pro (a debtor under the chosen heading, owner decision 1) can settle up', () => {
  it('the settle form reads the person, and Paid me back leaves Neha at 0 through the default account', async () => {
    // Added on the owed add form (a name and a heading), then lent 300 on her screen.
    const neha = await createPerson(seed.userId, {title: 'Neha', type: 'Friends', icon: 'user', color: ''});
    await createDebt(seed.userId, 300, '', neha, AT, 'Lend');
    const hook = await renderHookInApp(() => useSettleForm({debtorId: neha}));
    await waitFor(() => expect(hook.result.current.amount).toBe('300'));
    expect({name: hook.result.current.person?.name, theyOwe: hook.result.current.theyOwe}).toEqual({
      name: 'Neha',
      theyOwe: true,
    });
    const cashBefore = await balanceOf(seed.cash);
    await act(async () => hook.result.current.save());
    expect(await personBalance(neha)).toBe(0);
    // Paid back into the default account: +300.
    expect((await balanceOf(seed.cash)) - cashBefore).toBe(300);
  });
});

describe('DEBT-PRO-PERSON: a person added with Pro outlives Pro (audit 2026-11-29 H3, M1)', () => {
  it('trial: add Ravi, lend him 5,000 from HDFC; Pro ends: free Debts lists him at 5,000; Remove Pro data keeps him and the 5,000, also in the next backup', async () => {
    setEntitlement({state: 'trial'});
    const add = await renderHookInApp(() => useAccountForm(undefined, 'owed'));
    await waitFor(() => expect(add.result.current.personOffered).toBe(true));
    await act(async () => add.result.current.setPerson(true));
    await act(async () => {
      add.result.current.setName('Ravi');
      add.result.current.setHeading('Friends');
    });
    await act(async () => add.result.current.save());
    const ravi = (await getAllDebtorsByUserId(seed.userId)).find(person => person.title === 'Ravi')?.id ?? '';
    expect(ravi).not.toBe('');

    const move = await renderHookInApp(() => useTransferForm(undefined, {fromAccountId: seed.bank, toDebtorId: ravi}));
    await waitFor(() => expect(move.result.current.from).toBeDefined());
    await act(async () => move.result.current.setAmount('5000'));
    await act(async () => move.result.current.save());
    expect(await personBalance(ravi)).toBe(5000);
    expect(await balanceOf(seed.bank)).toBe(0); // 5,000 − 5,000

    // M1: Pro ends. Free Debts lists Ravi under Friends at 5,000 (Riya, with nothing between, beside him).
    setEntitlement({state: 'expired'});
    const debts = await renderHookInApp(() => useDebts());
    await waitFor(() => expect(debts.result.current.headings.length).toBeGreaterThan(0));
    const friends = debts.result.current.headings.find(heading => heading.label === 'Friends');
    expect(friends?.rows.map(row => [row.name, row.balance])).toEqual(
      expect.arrayContaining([
        ['Ravi', 5000],
        ['Riya', 0],
      ]),
    );

    // H3: Remove Pro data never removes a person or their debts; the lend moves to the default account.
    await removeProData();
    expect(await personBalance(ravi)).toBe(5000);
    expect((await getAllDebtsByUserId(seed.userId)).map(d => [d.debtorId, d.amount, d.type, d.accountId])).toEqual([
      [ravi, 5000, 'Lend', seed.cash],
    ]);
    const backup = await getAllData();
    expect(backup?.debtors.map(person => person.title)).toEqual(expect.arrayContaining(['Ravi', 'Riya']));
    expect(backup?.debts.map(debt => [debt.debtor.title, debt.amount, debt.type])).toEqual([['Ravi', 5000, 'Lend']]);
  });
});

// iOS walk 2026-11-29 (IOS-3): a lend made with Move needs no note (thesis), so its debt row has no
// description. Editing it, the form held Update dim and silent until one was typed. On edit the
// description is optional; adding a debt on the person's screen still asks for one, as 2.8 did.
describe('IOS-3: a debt with no description, as Move makes it, can be edited', () => {
  it('Update saves with the description left empty, and the field shows no error', async () => {
    const id = await createDebt(seed.userId, 300, '', riya, AT, 'Lend'); // as useTransferForm writes a Move with no note
    const editing = (await getAllDebtsByUserId(seed.userId)).find(d => d.id === id);
    const form = await renderHookInApp(() => useDebtForm(riya, editing));
    expect(form.result.current.debtName).toBe('');
    expect(form.result.current.isValid).toBe(true);
    expect(form.result.current.nameSchema.issues('')).toEqual([]);
    await act(async () => form.result.current.setDebtAmount('350'));
    await act(() => form.result.current.save());
    expect((await getAllDebtsByUserId(seed.userId)).map(d => [d.amount, d.description])).toEqual([[350, '']]);
  });

  it('adding a debt still asks for a description, and a long one is refused on edit too', async () => {
    const add = await renderHookInApp(() => useDebtForm(riya));
    await act(async () => add.result.current.setDebtAmount('120'));
    expect(add.result.current.isValid).toBe(false);
    expect(add.result.current.nameSchema.issues('')).not.toEqual([]);
    const id = await createDebt(seed.userId, 300, '', riya, AT, 'Lend');
    const editing = (await getAllDebtsByUserId(seed.userId)).find(d => d.id === id);
    const edit = await renderHookInApp(() => useDebtForm(riya, editing));
    await act(async () => edit.result.current.setDebtName('x'.repeat(26)));
    expect(edit.result.current.isValid).toBe(false);
  });
});

describe('DEBT-M7: a second tap while a debt form saves writes nothing more (audit 2026-11-29 M7)', () => {
  it('Add debt, twice in one frame: one row', async () => {
    const form = await renderHookInApp(() => useDebtForm(riya));
    await act(async () => {
      form.result.current.setDebtName('Lunch');
      form.result.current.setDebtAmount('120');
    });
    await act(async () => {
      await Promise.all([form.result.current.save(), form.result.current.save()]);
    });
    expect((await getAllDebtsByUserId(seed.userId)).map(d => d.amount)).toEqual([120]);
  });

  it('Update debt, twice in one frame: one change, and the row is still one', async () => {
    const id = await createDebt(seed.userId, 100, 'Lunch', riya, AT, 'Lend');
    const editing = (await getAllDebtsByUserId(seed.userId)).find(d => d.id === id);
    const update = jest.spyOn(debtService, 'updateDebtById');
    const form = await renderHookInApp(() => useDebtForm(riya, editing));
    await act(async () => form.result.current.setDebtAmount('150'));
    await act(async () => {
      await Promise.all([form.result.current.save(), form.result.current.save()]);
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect((await getAllDebtsByUserId(seed.userId)).map(d => d.amount)).toEqual([150]);
    update.mockRestore();
  });

  it('Add person, twice in one frame: one Asha', async () => {
    const form = await renderHookInApp(() => useDebtorForm());
    await act(async () => {
      form.result.current.setDebtorTitle('Asha');
      form.result.current.setHeading('Friends');
    });
    await act(async () => {
      await Promise.all([form.result.current.save(), form.result.current.save()]);
    });
    expect((await getAllDebtorsByUserId(seed.userId)).filter(person => person.title === 'Asha')).toHaveLength(1);
  });

  it('Settle up, twice in one frame: Riya is settled once, at 0, and Cash got 400 once', async () => {
    await createDebt(seed.userId, 400, '', riya, AT, 'Lend');
    const cashBefore = await balanceOf(seed.cash);
    const form = await renderHookInApp(() => useSettleForm({debtorId: riya}));
    await waitFor(() => expect(form.result.current.amount).toBe('400'));
    await act(async () => {
      await Promise.all([form.result.current.save(), form.result.current.save()]);
    });
    expect(await personBalance(riya)).toBe(0);
    expect((await balanceOf(seed.cash)) - cashBefore).toBe(400);
  });
});

describe('DEBT-DEL: deleting a person', () => {
  it('DT-11 refused while a row names an account; nothing deleted', async () => {
    await createDebt(seed.userId, 100, '', riya, AT, 'Lend', {accountId: seed.bank});
    await expect(deleteDebtorById(riya)).rejects.toBeInstanceOf(DebtorInUseError);
    expect(await getDebtorByDebtorId(riya)).not.toBeNull();
  });

  it('DT-12 a person with no rows is deleted', async () => {
    await deleteDebtorById(riya);
    expect(await getDebtorByDebtorId(riya)).toBeNull();
  });

  it('DEBT-1 a person whose rows name no account is refused too: under G2 those rows went through the default account', async () => {
    // Pro user; Cash counted at 0 on 1 Oct; lent Riya 1,000 on 10 Oct with no account (G2: out of Cash).
    await acceptCheckpoint(seed.userId, {accountId: seed.cash, balance: 0, date: '2026-10-01' as IsoDay, note: ''});
    await createDebt(seed.userId, 1000, '', riya, AT, 'Lend');
    const cashBefore = await balanceOf(seed.cash);
    expect(cashBefore).toBe(-1000);
    let refused = false;
    try {
      await deleteDebtorById(riya);
    } catch (error) {
      refused = error instanceof DebtorInUseError;
    }
    // Deleting would change Cash's balance without a word (design §19 G15, thesis P7).
    expect({refused, cash: await balanceOf(seed.cash)}).toEqual({refused: true, cash: -1000});
  });
});

describe('DEBT-TAB: the Debts tab adds up (S5) and agrees with net worth', () => {
  const readTab = async () => {
    const tab = await renderHookInApp(() => ({debts: useDebts(), worth: useNetWorth(true).worth}));
    await waitFor(() => expect(tab.result.current.debts.ready).toBe(true));
    await waitFor(() => expect(tab.result.current.worth).not.toBeNull());
    await waitFor(() => expect(tab.result.current.debts.headings.length).toBeGreaterThan(0));
    return tab.result.current;
  };

  it.each([5, 17, 29])('DT-13 history %i: rows = headings = Owed; Held − Owed = net worth', async n => {
    await randomHistory(seed, n, 40);
    const {debts, worth} = await readTab();
    if (!worth) {
      return;
    }
    for (const heading of debts.headings) {
      const rows = heading.rows.map(r => toMoneyUnits(r.balance));
      expect(heading.above).toBe(rows.filter(u => u > 0).reduce((s, u) => s + u, 0));
      expect(heading.below).toBe(rows.filter(u => u < 0).reduce((s, u) => s + u, 0));
    }
    expect(debts.above).toBe(debts.headings.reduce((s, h) => s + h.above, 0));
    const held = worth.accounts
      .filter(a => sideOfType(a.type) === 'held')
      .reduce((s, a) => s + toMoneyUnits(a.balance), 0);
    // Owed as a sum of balances is above + below; with held it is net worth (section 4).
    expect(held + debts.above + debts.below).toBe(toMoneyUnits(worth.total));
  });

  it('DT-14 presets: a card and a loan with no heading of their own are under Cards and Loans', async () => {
    await createAccount(seed.userId, {
      name: 'Bike loan',
      type: 'loan',
      openingBalance: -100,
      openingDate: null,
      icon: '',
      color: '',
    });
    const {debts} = await readTab();
    const byLabel = Object.fromEntries(debts.headings.map(h => [h.label, h.rows.map(r => r.name)]));
    expect(byLabel).toMatchObject({Cards: ['Amex'], Loans: ['Bike loan'], Friends: ['Riya']});
  });

  it('DT-15 a person under the same word as an account heading shares it', async () => {
    await services.createDebtor('Mom', seed.userId, 'user', 'cards', '#111111');
    const {debts} = await readTab();
    expect(debts.headings.filter(h => h.key === 'cards')).toHaveLength(1);
    expect(debts.headings.find(h => h.key === 'cards')?.rows.map(r => r.name)).toEqual(['Amex', 'Mom']);
  });

  it('DT-16 renaming a heading renames every account and person under it; no balance moves (Result 3)', async () => {
    await services.createDebtor('Mom', seed.userId, 'user', 'Cards', '#111111');
    const before = await getNetWorth(seed.userId, today());
    const {debts} = await readTab();
    const cards = debts.headings.find(h => h.key === 'cards');
    expect(cards).toBeDefined();
    await renameHeading(
      seed.userId,
      {accountIds: cards?.accountIds ?? [], debtorIds: cards?.debtorIds ?? []},
      ' Plastic  money ',
    );
    const after = await readTab();
    expect(after.debts.headings.find(h => h.label === 'Plastic money')?.rows.map(r => r.name)).toEqual(['Amex', 'Mom']);
    expect((await getNetWorth(seed.userId, today())).total).toBe(before.total);
    await expect(renameHeading(seed.userId, {accountIds: [seed.card], debtorIds: []}, '   ')).rejects.toMatchObject({
      rule: 'kindEmpty',
    });
    await expect(
      renameHeading(seed.userId, {accountIds: [seed.card], debtorIds: []}, 'x'.repeat(21)),
    ).rejects.toMatchObject({rule: 'kindTooLong'});
  });
});

describe('DEBT-FREE: free projection', () => {
  it('DT-17 without Pro the Debts tab lists people only and reads no net worth', async () => {
    setEntitlement();
    await createDebt(seed.userId, 300, '', riya, AT, 'Lend');
    const tab = await renderHookInApp(() => useDebts());
    await waitFor(() => expect(tab.result.current.headings.length).toBeGreaterThan(0));
    expect(tab.result.current.pro).toBe(false);
    expect(tab.result.current.headings.flatMap(h => h.rows.map(r => r.kind))).toEqual(['person']);
    expect(tab.result.current.above).toBe(toMoneyUnits(300));
  });

  it('DT-18 downgrade then upgrade keeps every account, move, count and balance', async () => {
    await randomHistory(seed, 7, 30);
    const before = {kept: await countKeptProData(), worth: await getNetWorth(seed.userId, today())};
    setEntitlement();
    const free = await renderHookInApp(() => useDebts());
    await waitFor(() => expect(free.result.current.pro).toBe(false));
    setEntitlement({state: 'subscribed'});
    const pro = await renderHookInApp(() => useDebts());
    await waitFor(() => expect(pro.result.current.pro).toBe(true));
    expect({kept: await countKeptProData(), worth: await getNetWorth(seed.userId, today())}).toEqual(before);
  });
});
