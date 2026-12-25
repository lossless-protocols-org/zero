/**
 * Entries made outside the app (2.8, iOS) are saved by the app through the
 * normal services, once each, with the queue told exactly what was saved.
 *
 * Tickets: audit 2026-11-08 §3.4.
 */
import {Alert} from 'react-native';
import {database} from '../../../../src/data/database/database';
import * as services from '../../../harness/services';
import {applyPendingEntries, parsePendingEntries} from '../../../../src/features/widgets/pendingEntries';

let mockQueue = '[]';
const mockRemove = jest.fn<void, [string[]]>();
// The iOS queue's module; the widget bridge stays absent (no widget to redraw here).
jest.mock('../../../../src/native/specs/NativePendingEntries', () => ({
  __esModule: true,
  default: {
    readPendingEntries: () => Promise.resolve(mockQueue),
    removePendingEntries: (ids: string[]) => mockRemove(ids),
  },
}));
import type {Category} from '../../../../src/data/database/models/Category';
import * as categories from '../../../../src/data/services/categoryService';
import {createAccount, resolveDefaultAccount} from '../../../../src/data/services/accountService';
import {clearErrorLog, getErrorLog} from '../../../../src/platform/errorLog';

type Raw = Partial<Record<'id' | 'title' | 'amount' | 'category_id' | 'date' | 'note', unknown>>;
const rows = (table: string): Promise<Raw[]> => database.get(table).query().unsafeFetchRaw();

const seed = async () => {
  await services.deleteAllData();
  const userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  const food = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
  const gone = await services.createCategory('Gone', userId, 'x', '#222222', 'expense');
  await services.softDeleteCategoryById(gone);
  return {food, gone};
};

beforeEach(() => {
  mockRemove.mockClear();
});

it('saves expenses and money in once, falls back from a deleted category, drops what cannot be saved', async () => {
  const {food, gone} = await seed();
  mockQueue = JSON.stringify([
    {id: 'q1', kind: 'expense', amount: 120, categoryId: food, title: 'Chai', date: '2026-11-06T09:15:00'},
    {id: 'q2', kind: 'expense', amount: 80, categoryId: gone, title: '', date: '2026-11-06T10:00:00'},
    {id: 'q3', kind: 'income', amount: 5000, categoryId: 'unknown', title: 'Gift', date: '2026-11-06T11:00:00'},
    {id: 'q4', kind: 'expense', amount: 1e15, categoryId: food, title: 'Too much', date: '2026-11-06T12:00:00'},
    {id: 'q5', kind: 'expense', amount: -3, categoryId: food, title: 'Negative', date: '2026-11-06T12:00:00'},
  ]);

  // The months written, for the app shell to refresh (this module never touches the store).
  expect(await applyPendingEntries()).toEqual(['2026-11']);
  const expenses = await rows('expenses');
  expect(expenses.map(e => [e.id, e.title, Number(e.amount), e.category_id]).sort()).toEqual([
    ['q1', 'Chai', 120, food],
    ['q2', 'Food', 80, food], // deleted category → the first active one, titled with its name
  ]);
  const incomes = await rows('incomes');
  expect(incomes.map(i => [i.id, Number(i.amount), i.date, i.note])).toEqual([['q3', 5000, '2026-11-06', 'Gift']]);
  // q4 is beyond what the currency allows: dropped (logged). q5 never parsed.
  // Each leaves the queue as soon as it is settled, one call each (audit §3.4).
  expect(mockRemove.mock.calls).toEqual([[['q1']], [['q2']], [['q3']], [['q4']]]);

  // The queue was not cleared (say the app died first): replaying saves nothing twice.
  await applyPendingEntries();
  expect(await rows('expenses')).toHaveLength(2);
  expect(await rows('incomes')).toHaveLength(1);
});

it('an expense with nowhere to go is dropped; money in waits for the income category repair', async () => {
  const {food} = await seed();
  // Every category archived, the income one included (no screen can do this: the services refuse it).
  await database.write(async () => {
    const all = await database.get<Category>('categories').query().fetch();
    await database.batch(
      ...all.map(c =>
        c.prepareUpdate(row => {
          row.categoryStatus = false;
        }),
      ),
    );
  });
  mockQueue = JSON.stringify([
    {id: 'q6', kind: 'expense', amount: 10, categoryId: food, title: 'Tea', date: '2026-11-06T09:00:00'},
    {id: 'q7', kind: 'income', amount: 20, categoryId: 'x', title: '', date: '2026-11-06T09:00:00'},
  ]);
  await applyPendingEntries();
  // The expense can never land (the user archived every expense category): dropped, so it stops
  // inflating the widget. The money in is kept: the repair below gives it somewhere to land.
  expect(mockRemove.mock.calls).toEqual([[['q6']]]);
  expect(await rows('incomes')).toEqual([]);

  const [user] = await services.getAllUsers();
  expect(await categories.ensureIncomeCategory(String(user?.id))).toBe(true); // what bootstrapSession runs
  mockQueue = JSON.stringify([
    {id: 'q7', kind: 'income', amount: 20, categoryId: 'x', title: '', date: '2026-11-06T09:00:00'},
  ]);
  await applyPendingEntries();
  expect((await rows('incomes')).map(i => i.id)).toEqual(['q7']);
  expect(mockRemove.mock.calls).toEqual([[['q6']], [['q7']]]);
});

it('keeps everything queued before onboarding', async () => {
  await services.deleteAllData();
  mockQueue = JSON.stringify([
    {id: 'q9', kind: 'expense', amount: 10, categoryId: 'x', title: '', date: '2026-11-06T09:00:00'},
  ]);
  await applyPendingEntries();
  expect(mockRemove).not.toHaveBeenCalled();
});

it('reads only well-formed entries', () => {
  expect(parsePendingEntries('not json')).toEqual([]);
  expect(parsePendingEntries('{"id":1}')).toEqual([]);
  expect(
    parsePendingEntries(
      JSON.stringify([
        {id: 'a', kind: 'expense', amount: 1, categoryId: 'c', title: '', date: '2026-11-06T09:00:00'},
        {id: 'b', kind: 'gift', amount: 1, categoryId: 'c', title: '', date: '2026-11-06T09:00:00'},
        {id: 'c', kind: 'expense', amount: 1, categoryId: 'c', title: '', date: '6 Nov'},
      ]),
    ).map(e => e.id),
  ).toEqual(['a']);
});

it('drops an expense dated off the calendar (createExpense refuses it), so it is not counted forever', async () => {
  const {food} = await seed();
  mockQueue = JSON.stringify([
    {id: 'q10', kind: 'expense', amount: 10, categoryId: food, title: 'Tea', date: '2026-02-30T09:00:00'},
  ]);
  await applyPendingEntries();
  expect(await rows('expenses')).toEqual([]);
  expect(mockRemove.mock.calls).toEqual([[['q10']]]);
});

/**
 * Audit 2026-11-29 (widget low): an entry the widget queued for a category
 * that was then merged away goes to the category it was merged into, not to
 * the first active one. The merge leaves no row behind, so it leaves a note.
 */
it('an entry queued for a merged-away category is saved in the category it was merged into', async () => {
  await services.deleteAllData();
  const userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  const first = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
  const snacks = await services.createCategory('Snacks', userId, 'x', '#222222', 'expense');
  const treats = await services.createCategory('Treats', userId, 'y', '#333333', 'expense');
  const sweets = await services.createCategory('Sweets', userId, 'z', '#444444', 'expense');
  // Snacks into Treats, then Treats into Sweets: an entry for Snacks follows both merges.
  await categories.mergeCategories(snacks, treats);
  await categories.mergeCategories(treats, sweets);
  mockQueue = JSON.stringify([
    {id: 'm1', kind: 'expense', amount: 40, categoryId: snacks, title: 'Samosa', date: '2026-11-06T09:15:00'},
    {id: 'm2', kind: 'expense', amount: 60, categoryId: treats, title: '', date: '2026-11-06T10:00:00'},
  ]);
  await applyPendingEntries();
  const expenses = await rows('expenses');
  expect(expenses.map(e => [e.id, e.title, e.category_id]).sort()).toEqual([
    ['m1', 'Samosa', sweets],
    ['m2', 'Sweets', sweets],
  ]);
  expect(expenses.some(e => e.category_id === first)).toBe(false);
});

// manual-2026-12 F34 (iOS twin of A-301): Siri / Add again queued no account, so the copy landed on the default.
describe("an Add again entry's account", () => {
  const accountOf = async (id: string): Promise<unknown> =>
    (await database.get('expenses').query().unsafeFetchRaw()).find(
      (row: {id?: unknown; account_id?: unknown}) => row.id === id,
    )?.account_id;

  it('saves an Add again entry to the account of the entry it repeats', async () => {
    const {food} = await seed();
    const [user] = await services.getAllUsers();
    const bank = await createAccount(String(user?.id), {
      name: 'Bank A',
      type: 'bank',
      openingBalance: 0,
      openingDate: null,
      icon: '',
      color: '',
    });
    mockQueue = JSON.stringify([
      {
        id: 'a1',
        kind: 'expense',
        amount: 60,
        categoryId: food,
        title: 'Milk',
        date: '2026-11-06T09:15:00',
        accountId: bank,
      },
    ]);
    await applyPendingEntries();
    expect(await accountOf('a1')).toBe(bank);
    expect(mockRemove.mock.calls).toEqual([[['a1']]]);
  });

  it('saves on the default account when that account can no longer be paid from, so it never sits queued', async () => {
    const {food} = await seed();
    const [user] = await services.getAllUsers();
    const {accountId: fallback} = await resolveDefaultAccount(String(user?.id));
    mockQueue = JSON.stringify([
      {
        id: 'a2',
        kind: 'expense',
        amount: 60,
        categoryId: food,
        title: 'Milk',
        date: '2026-11-06T09:15:00',
        accountId: 'acc_gone',
      },
    ]);
    clearErrorLog();
    await applyPendingEntries();
    expect(await accountOf('a2')).toBe(fallback);
    expect(mockRemove.mock.calls).toEqual([[['a2']]]);
    // Phase 4 review: the switch is never silent; Diagnostics shows it (no amount, no names).
    expect(getErrorLog().filter(entry => /saved on the default account/.test(entry.message))).toHaveLength(1);
  });

  it('reads an entry with no account, or a well-formed one, and refuses any other account value', () => {
    const entry = {id: 'x', kind: 'expense', amount: 1, categoryId: 'c', title: '', date: '2026-11-06T09:15:00'};
    expect(parsePendingEntries(JSON.stringify([entry, {...entry, id: 'y', accountId: 'acc_bank'}]))).toHaveLength(2);
    expect(parsePendingEntries(JSON.stringify([{...entry, accountId: 42}]))).toEqual([]);
  });
});

/**
 * Audit 2026-12-24 B101 (P0): Siri said "₹12.35 added to Food" for 12.345 and the app then
 * dropped the entry without a word. What was confirmed is what is saved: an amount with more
 * decimals than the currency has is rounded to them (half away from zero, as the confirmation
 * was written); one that can never be saved is said out loud, never only logged.
 */
describe('an amount the currency cannot hold as queued (B101)', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  beforeEach(() => alert.mockClear());

  it('too many decimals: saved rounded to the currency’s decimals, as the confirmation read', async () => {
    const {food} = await seed();
    mockQueue = JSON.stringify([
      {id: 'd1', kind: 'expense', amount: 12.345, categoryId: food, title: 'Chai', date: '2026-11-06T09:15:00'},
      {id: 'd2', kind: 'income', amount: 1.005, categoryId: 'x', title: '', date: '2026-11-06T09:15:00'},
    ]);
    await applyPendingEntries();
    expect((await rows('expenses')).map(e => [e.id, Number(e.amount)])).toEqual([['d1', 12.35]]);
    expect((await rows('incomes')).map(i => [i.id, Number(i.amount)])).toEqual([['d2', 1.01]]);
    expect(mockRemove.mock.calls).toEqual([[['d1']], [['d2']]]);
    expect(alert).not.toHaveBeenCalled();
  });

  it('a currency without decimals: 12.5 is saved as 13', async () => {
    await services.deleteAllData();
    const userId = await services.createUser('Yui', '');
    await services.createCurrency('JPY', '¥', 'Japanese Yen', userId);
    const food = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
    mockQueue = JSON.stringify([
      {id: 'y1', kind: 'expense', amount: 12.5, categoryId: food, title: 'Tea', date: '2026-11-06T09:15:00'},
      // Over the yen's largest amount (10^9): can never be saved.
      {id: 'y2', kind: 'expense', amount: 2_000_000_000, categoryId: food, title: 'Car', date: '2026-11-06T09:16:00'},
    ]);
    await applyPendingEntries();
    expect((await rows('expenses')).map(e => [e.id, Number(e.amount)])).toEqual([['y1', 13]]);
    // y2 leaves the queue (or the widget counts it for ever) and the user is told, once.
    expect(mockRemove.mock.calls).toEqual([[['y1']], [['y2']]]);
    expect(alert.mock.calls).toEqual([['Something you added outside zero couldn’t be saved. Please add it again.']]);
  });

  it('nothing is said when everything was saved, or was only kept for later', async () => {
    const {food} = await seed();
    mockQueue = JSON.stringify([
      {id: 'k1', kind: 'expense', amount: 10, categoryId: food, title: 'Tea', date: '2026-11-06T09:00:00'},
    ]);
    await applyPendingEntries();
    expect(alert).not.toHaveBeenCalled();
  });
});

/**
 * Audit 2026-12-24 B150: a Siri "Note" longer than the Money in form allows (50) was stored
 * uncut, so the entry could not be saved again in zero until a note never typed there was cut.
 */
it('cuts a money-in note to what the form allows (B150)', async () => {
  await seed();
  mockQueue = JSON.stringify([
    {id: 'n1', kind: 'income', amount: 10, categoryId: 'x', title: `  ${'n'.repeat(60)} `, date: '2026-11-06T09:00:00'},
  ]);
  await applyPendingEntries();
  expect((await rows('incomes')).map(i => i.note)).toEqual(['n'.repeat(50)]);
});
