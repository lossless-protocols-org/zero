import {database} from '../database/database';
import {User} from '../database/models/User';
import {Category} from '../database/models/Category';
import {Currency} from '../database/models/Currency';
import {Debtor} from '../database/models/Debtor';
import {Budget} from '../database/models/Budget';
import {Account} from '../database/models/Account';
import {RecurringRule} from '../database/models/RecurringRule';
import {toCadence, toRuleTarget} from '../../domain/recurrence';
import {toCategoryKind} from './categoryKind';
import {toCheckpointKind} from '../../domain/accounts';
import {sanitizeString, DEFAULTS} from '../../domain/sanitize';
import {normalizeDebtType} from '../../domain/debtType';
import {compareDateKeys} from '../../domain/dates';
import type {ExportDraft} from '../backup/export/format';
import {appendErrorLog} from '../../platform/errorLog';
import {UNKNOWN_NAME} from '../../i18n/displayNames';
import {DEFAULT_MONTH_START_DAY, toMonthStartDay} from '../../domain/period';

export type {ExportDraft} from '../backup/export/format';

/**
 * Raw row shapes (column names) for the two big tables. They are read with
 * `unsafeFetchRaw` (L4, v2.7.1): the export only copies their fields, and
 * hydrating a Model per row at 10k rows was estimated at ~8 MB of transient
 * objects (FIX_PLAN L4; not measured in-repo).
 * Keep in step with schema.ts / models/Expense.ts / models/Debt.ts.
 */
interface RawExpenseRow {
  id: string;
  recurring_id: string | null;
  title: string;
  amount: number;
  description: string | null;
  category_id: string;
  date: string;
  account_id: string;
  created_at: number;
  updated_at: number;
}
interface RawDebtRow {
  /** v6 (D-M): a let-go settlement's expense or money in. */
  flow_id: string | null;
  amount: number;
  description: string;
  debtor_id: string;
  date: string;
  type: string;
  account_id: string | null;
  created_at: number;
  updated_at: number;
}
interface RawTransferRow {
  recurring_id: string | null;
  from_account_id: string;
  to_account_id: string;
  amount: number;
  date: string;
  note: string | null;
  created_at: number;
  updated_at: number;
}
interface RawCheckpointRow {
  account_id: string;
  balance: number;
  date: string;
  gap: number;
  kind: string;
  note: string | null;
  created_at: number;
  updated_at: number;
}
interface RawRefundRow {
  expense_id: string;
  account_id: string;
  amount: number;
  date: string;
  note: string | null;
  created_at: number;
  updated_at: number;
}
interface RawIncomeRow {
  id: string;
  recurring_id: string | null;
  category_id: string;
  account_id: string;
  amount: number;
  date: string;
  note: string | null;
  created_at: number;
  updated_at: number;
}

const assertColumns = (row: object | undefined, columns: readonly string[], table: string): void => {
  if (!row) {
    return;
  }
  const missing = columns.filter(column => !(column in row));
  if (missing.length > 0) {
    throw new Error(`Raw ${table} row lacks column(s) ${missing.join(', ')} — schema drifted from getService`);
  }
};

/**
 * Gets all data from the database in a format suitable for export/import.
 * Sanitizes all values before returning.
 */
export const getAllData = async (): Promise<ExportDraft | null> => {
  try {
    // unsafeFetchRaw is typed any[]; the row shapes above are what schema.ts
    // defines, and exportRoundTrip.test.ts proves the output byte for byte.
    const expenseRows: Promise<RawExpenseRow[]> = database.get('expenses').query().unsafeFetchRaw();
    const debtRows: Promise<RawDebtRow[]> = database.get('debts').query().unsafeFetchRaw();
    const refundRows: Promise<RawRefundRow[]> = database.get('refunds').query().unsafeFetchRaw();
    const incomeRows: Promise<RawIncomeRow[]> = database.get('incomes').query().unsafeFetchRaw();
    const transferRows: Promise<RawTransferRow[]> = database.get('transfers').query().unsafeFetchRaw();
    const checkpointRows: Promise<RawCheckpointRow[]> = database.get('checkpoints').query().unsafeFetchRaw();
    const [
      users,
      categories,
      expenses,
      currencies,
      debtors,
      debts,
      budgets,
      accounts,
      refunds,
      incomes,
      transfers,
      checkpoints,
      rules,
    ] = await Promise.all([
      database.get<User>('users').query().fetch(),
      database.get<Category>('categories').query().fetch(),
      expenseRows,
      database.get<Currency>('currencies').query().fetch(),
      database.get<Debtor>('debtors').query().fetch(),
      debtRows,
      database.get<Budget>('budgets').query().fetch(),
      database.get<Account>('accounts').query().fetch(),
      refundRows,
      incomeRows,
      transferRows,
      checkpointRows,
      database.get<RecurringRule>('recurring_rules').query().fetch(),
    ]);

    // Raw rows skip the model layer's column mapping, so a renamed column
    // would surface as `undefined` fields and a file full of "Unknown"
    // categories; fail loudly instead.
    assertColumns(
      expenses[0],
      ['id', 'title', 'amount', 'category_id', 'date', 'account_id', 'created_at'],
      'expenses',
    );
    assertColumns(debts[0], ['amount', 'description', 'debtor_id', 'date', 'type', 'created_at'], 'debts');
    assertColumns(refunds[0], ['expense_id', 'account_id', 'amount', 'date', 'note', 'created_at'], 'refunds');
    assertColumns(incomes[0], ['category_id', 'account_id', 'amount', 'date', 'note', 'created_at'], 'incomes');
    assertColumns(debts[0], ['account_id'], 'debts');
    assertColumns(expenses[0], ['recurring_id'], 'expenses');
    assertColumns(incomes[0], ['recurring_id'], 'incomes');
    assertColumns(transfers[0], ['recurring_id'], 'transfers');
    assertColumns(debts[0], ['flow_id'], 'debts');
    assertColumns(incomes[0], ['id'], 'incomes');
    assertColumns(
      transfers[0],
      ['from_account_id', 'to_account_id', 'amount', 'date', 'note', 'created_at'],
      'transfers',
    );
    assertColumns(
      checkpoints[0],
      ['account_id', 'balance', 'date', 'gap', 'kind', 'note', 'created_at'],
      'checkpoints',
    );

    // Accounts are referenced by name; entries on the default account omit it.
    const accountNameById = new Map(accounts.map(a => [a.id, a.name]));
    const defaultAccountIds = new Set(accounts.filter(a => a.isDefault).map(a => a.id));
    const accountRef = (accountId: string): string | undefined =>
      defaultAccountIds.has(accountId) ? undefined : accountNameById.get(accountId);
    // v6 references name every account, the default included: a transfer's end or a checkpoint's
    // account is never implied, and a debt's omitted account means none. An id whose account is
    // gone is named Unknown, which the restore makes into an account rather than lose the row.
    const accountName = (accountId: string): string => accountNameById.get(accountId) ?? UNKNOWN_NAME;

    // Refunds travel nested in their expense (export v5), oldest first.
    const refundsByExpense = new Map<string, RawRefundRow[]>();
    for (const refund of refunds) {
      const list = refundsByExpense.get(refund.expense_id) ?? [];
      list.push(refund);
      refundsByExpense.set(refund.expense_id, list);
    }

    const categoryMap = new Map<string, string>();
    categories.forEach(c => {
      categoryMap.set(c.id, c.name);
    });

    // P9: rules travel in a fixed order with handles r1, r2…, so a backup of a restore is the same
    // file (ids are made anew by every restore). A made row names its rule's handle while the rule
    // exists; a dangling id is left out rather than point at nothing.
    const ruleBodies = rules
      .map(rule => {
        const target = toRuleTarget(rule.target);
        return {
          id: rule.id,
          body: {
            target,
            title: rule.title,
            // A transfer has none; a category gone since is named Unknown, which the restore makes.
            category: target === 'transfer' ? undefined : {name: categoryMap.get(rule.categoryId) ?? UNKNOWN_NAME},
            account: accountName(rule.accountId),
            toAccount: rule.toAccountId === null ? undefined : accountName(rule.toAccountId),
            amount: rule.amount,
            cadence: toCadence(rule.cadence),
            interval: rule.interval,
            startDate: rule.startDate,
            endDate: rule.endDate,
            nextIndex: rule.nextIndex,
            remindDaysBefore: rule.remindDaysBefore,
            active: rule.ruleStatus,
            createdAt: rule.createdAt.getTime(),
            updatedAt: rule.updatedAt.getTime(),
          },
        };
      })
      .map(rule => ({...rule, key: JSON.stringify(rule.body)}))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const refById = new Map(ruleBodies.map((rule, i) => [rule.id, `r${i + 1}`]));
    const ruleRef = (recurringId: string | null): string | undefined =>
      recurringId === null ? undefined : refById.get(recurringId);

    // D-M: a let-go settlement's two rows share a handle s1, s2… in debt order, so a backup of a
    // restore is the same file. A link whose expense or money in is gone is left out.
    const flowIds = new Set([...expenses.map(e => e.id), ...incomes.map(i => i.id)]);
    const settlementByFlowId = new Map<string, string>();
    for (const debt of debts) {
      if (debt.flow_id && flowIds.has(debt.flow_id) && !settlementByFlowId.has(debt.flow_id)) {
        settlementByFlowId.set(debt.flow_id, `s${settlementByFlowId.size + 1}`);
      }
    }
    const settlementRef = (flowId: string): string | undefined => settlementByFlowId.get(flowId);

    const debtorMap = new Map<string, string>();
    debtors.forEach(d => {
      debtorMap.set(d.id, d.title);
    });

    return {
      users: users.map(u => ({
        username: u.username,
        email: u.email,
        // v6 (P11): named only when the user chose a day; omitted means the 1st.
        ...(toMonthStartDay(u.monthStartDay) === DEFAULT_MONTH_START_DAY
          ? {}
          : {monthStartDay: toMonthStartDay(u.monthStartDay)}),
      })),
      // Key order everywhere below is validate.ts's schema order, so an
      // export → import → export round trip is byte-identical.
      categories: categories.map(c => ({
        name: c.name,
        categoryStatus: c.categoryStatus,
        icon: sanitizeString(c.icon, DEFAULTS.icon),
        color: sanitizeString(c.color, DEFAULTS.color),
        kind: toCategoryKind(c.kind),
        sortOrder: c.sortOrder,
      })),
      expenses: expenses.map(e => {
        const ownRefunds = (refundsByExpense.get(e.id) ?? []).sort((a, b) => compareDateKeys(a.date, b.date, 1));
        return {
          title: e.title,
          amount: e.amount,
          description: e.description ?? '',
          category: {name: categoryMap.get(e.category_id) ?? UNKNOWN_NAME},
          date: e.date,
          account: accountRef(e.account_id),
          createdAt: e.created_at,
          updatedAt: e.updated_at,
          refunds:
            ownRefunds.length === 0
              ? undefined
              : ownRefunds.map(r => ({
                  amount: r.amount,
                  date: r.date,
                  note: r.note ?? '',
                  createdAt: r.created_at,
                  updatedAt: r.updated_at,
                  // v6: a refund to another account than its expense's (3.0) names it; otherwise omitted.
                  account: r.account_id === e.account_id ? undefined : accountName(r.account_id),
                })),
          recurring: ruleRef(e.recurring_id),
          settlement: settlementRef(e.id),
        };
      }),
      currencies: currencies.map(c => ({
        code: c.code,
        symbol: c.symbol,
        name: c.name,
      })),
      debtors: debtors.map(d => ({
        title: d.title,
        debtorStatus: d.debtorStatus,
        icon: sanitizeString(d.icon, DEFAULTS.icon),
        type: d.type ?? DEFAULTS.type,
        color: sanitizeString(d.color, DEFAULTS.color),
      })),
      debts: debts.map(d => ({
        amount: d.amount,
        description: d.description,
        debtor: {title: debtorMap.get(d.debtor_id) ?? UNKNOWN_NAME},
        date: d.date,
        type: normalizeDebtType(d.type),
        createdAt: d.created_at,
        updatedAt: d.updated_at,
        account: d.account_id ? accountName(d.account_id) : undefined,
        settlement: d.flow_id ? settlementRef(d.flow_id) : undefined,
      })),
      // Per-category budgets carry their category NAME (ids are minted fresh on
      // import). One whose category no longer exists has nothing to attach to
      // and is left out rather than imported as an orphan.
      budgets: budgets.flatMap(b => {
        if (b.budgetType === 'category') {
          const name = b.categoryId ? categoryMap.get(b.categoryId) : undefined;
          if (!name) {
            return [];
          }
          return [{amount: b.amount, month: b.month, budgetType: b.budgetType, category: {name}}];
        }
        return [{amount: b.amount, month: b.month, budgetType: b.budgetType}];
      }),
      accounts: accounts.map(a => ({
        name: a.name,
        type: a.type,
        currency: a.currency,
        openingBalance: a.openingBalance,
        openingDate: a.openingDate,
        isDefault: a.isDefault,
        accountStatus: a.accountStatus,
        sortOrder: a.sortOrder,
        icon: a.icon,
        color: a.color,
        // Written only when the user gave one, so a file without kinds is byte for byte what it was.
        ...(a.kind ? {kind: a.kind} : {}),
      })),
      incomes: incomes.map(i => ({
        amount: i.amount,
        date: i.date,
        category: {name: categoryMap.get(i.category_id) ?? UNKNOWN_NAME},
        note: i.note ?? '',
        account: accountRef(i.account_id),
        createdAt: i.created_at,
        updatedAt: i.updated_at,
        recurring: ruleRef(i.recurring_id),
        settlement: settlementRef(i.id),
      })),
      transfers: transfers.map(t => ({
        fromAccount: accountName(t.from_account_id),
        toAccount: accountName(t.to_account_id),
        amount: t.amount,
        date: t.date,
        note: t.note ?? '',
        createdAt: t.created_at,
        updatedAt: t.updated_at,
        recurring: ruleRef(t.recurring_id),
      })),
      checkpoints: checkpoints.map(c => ({
        account: accountName(c.account_id),
        balance: c.balance,
        date: c.date,
        gap: c.gap,
        kind: toCheckpointKind(c.kind),
        note: c.note ?? '',
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      })),
      recurring: ruleBodies.map(rule => ({ref: refById.get(rule.id) ?? '', ...rule.body})),
    };
  } catch (error) {
    // Callers show the export-failed dialog; keep the cause in Diagnostics.
    appendErrorLog(error, false);
    return null;
  }
};
