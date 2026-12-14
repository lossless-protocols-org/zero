/**
 * Law L5 (handbook/blueprint/ZERO_3.0_ENTITLEMENT.md): the Free view is a projection of the same
 * rows. On one database, for one calendar month, a user reads the same Spent, Money in and Kept
 * with Pro and without it, wherever the figure is read: the month summary read, Home (useMonthView
 * over the real store) and the widget snapshot. Launch item A-07.
 *
 * The data is everything Pro adds, on top of the 3,000-entry accounts seed restored the way a
 * phone restores it (bank, card, investment, 200 transfers, 12 balance checks): a loan, a card
 * bill paid by transfer, a balance check, a second income category with money in, an expense on
 * the card, a recurring bill still due this month, a person, and a budget.
 *
 * The tier is switched where the app switches it: the entitlement store (the test stand-in for the
 * billing answer); `proGate`, `capsOf`, the hooks and the widget publisher all run for real. No
 * recurring producer runs here, and the test checks that no row was written between the two reads.
 *
 * Two figures differ by design, and each is asserted as the exact intended amount (item A-06
 * names them in the Pro-ended notice):
 * - D-2 Budget left: with Pro, bills still due this month are set aside; without, they are not.
 * - D-3 Debts: with Pro, what is owed on cards and loans is in the Debts tab; without, people only.
 * And D-1: a month start day other than the 1st applies with Pro only.
 */
import {act, waitFor} from '@testing-library/react-native';
import {store} from '../../src/store/store';
import {resetSession} from '../../src/store/rootReducer';
import {fetchUserData} from '../../src/store/slices/userIdSlice';
import {setMonthSelection} from '../../src/store/slices/monthSelectionSlice';
import {validateExportEnvelope} from '../../src/data/backup/export/validate';
import {upgradeExportData} from '../../src/data/backup/export/upgrader';
import {importAllData} from '../../src/data/services/importService';
import {database} from '../../src/data/database/database';
import {getMonthSummary} from '../../src/data/services/periodSummaryService';
import {createAccount} from '../../src/data/services/accountService';
import {getAccountBalance} from '../../src/data/services/netWorthService';
import {createTransfer} from '../../src/data/services/transferService';
import {createCheckpoint} from '../../src/data/services/checkpointService';
import {createCategory} from '../../src/data/services/categoryService';
import {createRule} from '../../src/data/services/recurringService';
import {createDebt} from '../../src/data/services/debtService';
import {setMonthStartDay} from '../../src/data/services/userService';
import {capsOf} from '../../src/pro/features';
import {getAppliedPro} from '../../src/pro/proGate';
import {effectivePeriod, setStoredMonthStartDay} from '../../src/pro/monthStart';
import {keptOf} from '../../src/domain/periodMath';
import {toMoneyUnits} from '../../src/domain/money';
import {useMonthView} from '../../src/ui/hooks/useMonthView';
import {useDebts} from '../../src/features/money/screens/DebtsScreen/useDebts';
import {publishWidgetSnapshot} from '../../src/features/widgets/publish';
import type {WidgetSnapshot} from '../../src/features/widgets/snapshot';
import {widgetAmountsPreference} from '../../src/platform/widgetPreferences';
import {MODEL_CLASSES} from '../../src/data/database/models/modelClasses';
import * as services from '../harness/services';
import {seedBackup} from '../harness/seed';
import {renderHookInApp} from '../harness/render';
import {resetEntitlement, setEntitlement} from '../harness/mocks/entitlement';

jest.mock('react-i18next', () => require('../harness/mocks/reactI18next'));
jest.mock('../../src/pro/entitlementStore', () => require('../harness/mocks/entitlement').entitlementStoreMock());
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../harness/mocks/focusEffect'),
}));
const mockWriteSnapshot = jest.fn<void, [string]>();
jest.mock('../../src/native/specs/NativeWidgetBridge', () => ({
  __esModule: true,
  default: {writeSnapshot: (json: string) => mockWriteSnapshot(json)},
}));

jest.setTimeout(240_000);

// 15 October 2026: October is the month under way, and the seed (which ends on 1 November) fills it.
const NOW = new Date(2026, 9, 15, 12, 0, 0);
const MONTH = '2026-10';
const RENT = 18_000;
const BUDGET = 400_000;
const LOAN = 250_000;

type Tier = 'pro' | 'free';
const become = async (tier: Tier): Promise<void> => {
  await act(async () => {
    if (tier === 'pro') {
      setEntitlement({state: 'subscribed'});
    } else {
      resetEntitlement();
    }
  });
  expect(getAppliedPro()).toBe(tier === 'pro');
};

/** How many rows every table holds: the two tiers must be read over the very same data. */
const rowCounts = async (): Promise<Record<string, number>> =>
  Object.fromEntries(
    await Promise.all(
      MODEL_CLASSES.map(async model => [model.table, await database.get(model.table).query().fetchCount()] as const),
    ),
  );

interface Figures {
  /** periodSummaryService, for the period the tier gives the month. */
  read: {spent: number; received: number; kept: number};
  /** Home: useMonthView over the store. */
  home: {
    spent: number;
    received: number;
    kept: number;
    budgetLeft: number | null;
    budgetFree: number | null;
    bills: number;
  };
  /** The widget snapshot's own raw figures, and the text it shows. */
  widget: {
    spent: number;
    received: number;
    kept: number;
    budget: number | null;
    billsStillDue: number;
    monthStartDay: number;
    budgetText: string | null;
    incomeLine: string | null;
  };
  /** The Debts tab's two totals, in money units. */
  debts: {above: number; below: number; pro: boolean};
}

let userId = '';
let storedDay: number | null = null;

const figures = async (tier: Tier): Promise<Figures> => {
  await become(tier);
  const summary = await getMonthSummary(userId, effectivePeriod(MONTH, storedDay, capsOf(getAppliedPro())));

  store.dispatch(setMonthSelection({monthIndex: 9, year: 2026}));
  const home = await renderHookInApp(() => useMonthView({withCommitments: true}));
  await waitFor(() => expect(home.result.current.totals.count).toBeGreaterThan(0));
  await waitFor(() => expect(home.result.current.budget).not.toBeNull());
  if (tier === 'pro') {
    await waitFor(() => expect(home.result.current.commitments?.bills).toBeGreaterThan(0));
  } else {
    await act(() => Promise.resolve());
  }
  const {totals, budget, commitments} = home.result.current;
  await home.unmount();

  mockWriteSnapshot.mockClear();
  await publishWidgetSnapshot(NOW);
  const call = mockWriteSnapshot.mock.calls.at(-1);
  if (!call) {
    throw new Error('the widget publisher wrote nothing');
  }
  const snapshot = JSON.parse(call[0]) as WidgetSnapshot; // the publisher's own JSON.stringify of a WidgetSnapshot
  if (!snapshot.live) {
    throw new Error('the snapshot has no figures');
  }

  const debts = await renderHookInApp(() => useDebts());
  await waitFor(() => expect(debts.result.current.ready).toBe(true));
  await waitFor(() => expect(debts.result.current.headings.length).toBeGreaterThan(tier === 'pro' ? 1 : 0));
  const {above, below, pro} = debts.result.current;
  await debts.unmount();

  return {
    read: {spent: summary.spent, received: summary.received, kept: summary.kept},
    home: {
      spent: totals.spent,
      received: totals.received,
      kept: keptOf(totals.received, totals.spent),
      budgetLeft: budget ? budget.left : null,
      budgetFree: budget ? budget.free : null,
      bills: commitments?.bills ?? 0,
    },
    widget: {
      spent: snapshot.live.spentMonth,
      received: snapshot.live.received,
      kept: keptOf(snapshot.live.received, snapshot.live.spentMonth),
      budget: snapshot.live.budget,
      billsStillDue: snapshot.live.billsStillDue,
      monthStartDay: snapshot.monthStartDay,
      budgetText: snapshot.budget?.text ?? null,
      incomeLine: snapshot.incomeLine,
    },
    debts: {above, below, pro},
  };
};

let pro: Figures;
let free: Figures;

beforeAll(async () => {
  jest.useFakeTimers({now: NOW, advanceTimers: true});
  widgetAmountsPreference.set(true);
  await services.deleteAllData();
  store.dispatch(resetSession());
  resetEntitlement();
  setStoredMonthStartDay(null);

  const validation = validateExportEnvelope(seedBackup(3000, {accounts: true}));
  if (!validation.success || !validation.data) {
    throw new Error(validation.error ?? 'the seed did not validate');
  }
  ({userId} = await importAllData(upgradeExportData(validation.data)));

  const accounts = await database.get('accounts').query().fetch();
  const idOf = (type: string): string => {
    const found = accounts.find(account => (account._raw as unknown as {type: string}).type === type); // the accounts table's own column
    if (!found) {
      throw new Error(`the seed has no ${type} account`);
    }
    return found.id;
  };
  const [bank, card] = [idOf('bank'), idOf('card')];
  const food = await createCategory('A-07 bills', userId, 'home', '#111111', 'expense');

  // Everything Pro adds, dated inside October.
  await createAccount(userId, {
    name: 'Car loan',
    type: 'loan',
    openingBalance: -LOAN,
    openingDate: null,
    icon: 'car',
    color: '#333333',
  });
  await createTransfer(userId, {
    fromAccountId: bank,
    toAccountId: card,
    amount: 12_000,
    date: '2026-10-10',
    note: 'card bill',
  });
  await createCheckpoint(userId, {
    accountId: bank,
    balance: 90_000,
    date: '2026-10-12',
    gap: 0,
    kind: 'adjustment',
    note: '',
  });
  const freelance = await createCategory('Freelance', userId, 'coins', '#3D9960', 'income');
  await services.createIncome(userId, {
    categoryId: freelance,
    amount: 7_500,
    date: '2026-10-09',
    note: 'logo',
    accountId: bank,
  });
  await services.createExpense(userId, 'Flight', 6_400, '', food, '2026-10-11T09:00:00', {accountId: card});
  await services.createExpense(userId, 'Chai', 20, '', food, '2026-10-15T08:00:00');
  // A bill still to come this month (the 20th), on the bank account. Created as of today, so nothing is behind.
  await createRule(
    userId,
    {
      target: 'expense',
      title: 'Rent',
      categoryId: food,
      accountId: bank,
      toAccountId: null,
      amount: RENT,
      cadence: 'monthly',
      interval: 1,
      startDate: '2026-10-20',
      endDate: null,
      remindDaysBefore: null,
    },
    '2026-10-15',
  );
  const riya = await services.createDebtor('Riya', userId, 'user', 'Person', '#222222');
  await createDebt(userId, 700, 'lent', riya, '2026-10-08T10:00:00', 'Lend');
  await services.upsertBudget(userId, BUDGET, {kind: 'month', yearMonth: MONTH});
  await store.dispatch(fetchUserData());

  const before = await rowCounts();
  pro = await figures('pro');
  free = await figures('free');
  // The two reads saw the same rows: nothing made an entry in between (no producer runs here).
  expect(await rowCounts()).toEqual(before);
  expect(before['recurring_rules']).toBe(1);
  expect(before['transfers']).toBe(201);
  expect(before['checkpoints']).toBe(13);
});

afterAll(() => {
  resetEntitlement();
  jest.useRealTimers();
});

describe('the same data, the same calendar month, with Pro and without', () => {
  it('the data is the kind that could differ: entries off the default account, on a card, from a second income category', async () => {
    const expenses = (await database.get('expenses').query().unsafeFetchRaw()) as Array<{account_id: string}>; // raw rows of the expenses table
    // Cast: raw rows carry the accounts table's columns, named below.
    const accounts = (await database.get('accounts').query().unsafeFetchRaw()) as Array<{
      id: string;
      is_default: boolean;
      type: string;
    }>; // raw rows of the accounts table
    const defaultId = accounts.find(account => account.is_default)?.id;
    expect(expenses.filter(expense => expense.account_id !== defaultId).length).toBeGreaterThan(1000);
    expect(accounts.map(account => account.type).sort()).toEqual(['bank', 'card', 'cash', 'investment', 'loan']);
  });

  it('Spent, Money in and Kept are the same figure in both tiers: the month read, Home and the widget', () => {
    expect(free.read).toEqual(pro.read);
    expect({spent: free.home.spent, received: free.home.received, kept: free.home.kept}).toEqual({
      spent: pro.home.spent,
      received: pro.home.received,
      kept: pro.home.kept,
    });
    expect({spent: free.widget.spent, received: free.widget.received, kept: free.widget.kept}).toEqual({
      spent: pro.widget.spent,
      received: pro.widget.received,
      kept: pro.widget.kept,
    });
    expect(free.widget.incomeLine).toBe(pro.widget.incomeLine);
  });

  it('and the same figure wherever it is read: Home and the widget agree with the month read, in exact money units', () => {
    for (const tier of [pro, free]) {
      for (const place of [tier.home, tier.widget]) {
        expect(toMoneyUnits(place.spent)).toBe(toMoneyUnits(tier.read.spent));
        expect(toMoneyUnits(place.received)).toBe(toMoneyUnits(tier.read.received));
        expect(toMoneyUnits(place.kept)).toBe(toMoneyUnits(tier.read.kept));
      }
      expect(toMoneyUnits(tier.read.kept)).toBe(toMoneyUnits(tier.read.received) - toMoneyUnits(tier.read.spent));
    }
  });

  it('the figures are October’s, pinned: a transfer, a balance check and a loan are in none of them', () => {
    expect(pro.read).toEqual(PINNED);
  });

  it('D-2, by design: what is free of the budget is lower with Pro by exactly the bill still due (18,000), on Home and on the widget', () => {
    expect([pro.home.bills, free.home.bills]).toEqual([RENT, 0]);
    expect([pro.widget.billsStillDue, free.widget.billsStillDue]).toEqual([RENT, 0]);
    // What is left of the budget before bills is one figure in both tiers: budget less Spent.
    expect(pro.home.budgetLeft).not.toBeNull();
    expect(free.home.budgetLeft).toBe(pro.home.budgetLeft);
    expect(toMoneyUnits(free.home.budgetLeft ?? 0)).toBe(toMoneyUnits(BUDGET) - toMoneyUnits(free.read.spent));
    // What is free to spend once bills are paid: the whole of it without Pro, less the rent with Pro.
    expect(free.home.budgetFree).toBe(free.home.budgetLeft);
    expect(toMoneyUnits(free.home.budgetFree ?? 0) - toMoneyUnits(pro.home.budgetFree ?? 0)).toBe(toMoneyUnits(RENT));
    expect([pro.widget.budget, free.widget.budget]).toEqual([BUDGET, BUDGET]);
    expect(free.widget.budgetText).not.toBe(pro.widget.budgetText);
  });

  it('D-3, by design: the Debts tab loses exactly what is owed on the card and the loan; people are the same', async () => {
    expect([pro.debts.pro, free.debts.pro]).toEqual([true, false]);
    // What people owe (the seed's people, and Riya's 700) is one figure in both.
    expect(free.debts.above).toBe(pro.debts.above);
    expect(pro.debts.above).toBe(PINNED_PEOPLE_OWE_UNITS);
    // What the user owes people is in both; Pro adds the loan (250,000) and what is owed on the card.
    expect(free.debts.below).toBe(PINNED_OWED_TO_PEOPLE_UNITS);
    expect(pro.debts.below - free.debts.below).toBe(-(toMoneyUnits(LOAN) + PINNED_CARD_OWED_UNITS));
    // And the card figure is the card's own balance, read another way.
    const accounts = (await database.get('accounts').query().unsafeFetchRaw()) as Array<{id: string; type: string}>; // raw rows of the accounts table
    const card = accounts.find(account => account.type === 'card');
    const balance = await getAccountBalance(userId, card?.id ?? '', '2026-10-15');
    expect(toMoneyUnits(balance.balance)).toBe(-PINNED_CARD_OWED_UNITS);
  });
});

describe('D-1, by design: a month that starts on the 7th applies with Pro only', () => {
  let pro7: Figures;
  let free7: Figures;

  beforeAll(async () => {
    await setMonthStartDay(userId, 7);
    storedDay = 7;
    await act(async () => setStoredMonthStartDay(7));
    await store.dispatch(fetchUserData());
    pro7 = await figures('pro');
    free7 = await figures('free');
  });

  it('without Pro the stored day is ignored: every figure is the calendar month’s, as before', () => {
    expect(free7.read).toEqual(free.read);
    expect({...free7.home}).toEqual({...free.home});
    expect(free7.widget).toEqual(free.widget);
    expect(free7.widget.monthStartDay).toBe(1);
  });

  it('with Pro the month is 7 October to 6 November, and its figures are that month’s', () => {
    expect(pro7.widget.monthStartDay).toBe(7);
    expect(pro7.read).not.toEqual(pro.read);
    expect(toMoneyUnits(pro7.home.spent)).toBe(toMoneyUnits(pro7.read.spent));
    expect(toMoneyUnits(pro7.widget.spent)).toBe(toMoneyUnits(pro7.read.spent));
    expect(toMoneyUnits(pro7.home.received)).toBe(toMoneyUnits(pro7.read.received));
  });
});

/** October 2026 on this data, read once and written down. A change here is a change to a money figure. */
const PINNED = {spent: 123_341, received: 63_500, kept: -59_841};
const PINNED_PEOPLE_OWE_UNITS = 127_890_000;
const PINNED_OWED_TO_PEOPLE_UNITS = -541_030_000;
const PINNED_CARD_OWED_UNITS = 23_180_000;
