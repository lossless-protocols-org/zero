import {Q} from '@nozbe/watermelondb';
import {database} from '../database/database';
import {Account} from '../database/models/Account';
import type {Expense} from '../database/models/Expense';
import type {Income} from '../database/models/Income';
import type {Refund} from '../database/models/Refund';
import type {Debt} from '../database/models/Debt';
import type {ProDataPart} from './proDataService';

/**
 * Accounts, transfers and checkpoints as Pro data kept (3.0 law L9,
 * ZERO_3.0_ENTITLEMENT.md §4). A free user sees one account, the default,
 * and no transfer or checkpoint: what a restored Pro backup or a lapsed
 * subscription leaves is counted, and consolidated only on the user's own
 * request.
 *
 * Counted: every account but the default, every transfer, every checkpoint.
 * Removing: entries (expenses, money in, refunds) and debts on another
 * account move to the default; transfers and checkpoints are deleted; then the
 * other accounts, which nothing refers to any more. The default account,
 * its name and its opening balance stay: it is the account Free uses.
 * People (`debtors`) are Free and are never removed: a person and every row
 * with them stay, their rows on the default account (audit 2026-11-29 H3).
 */

const defaultsByUser = async (): Promise<Map<string, string>> => {
  const defaults = await database.get<Account>('accounts').query(Q.where('is_default', true)).fetch();
  return new Map(defaults.map(account => [account.userId, account.id]));
};

const countsByKind = async () => {
  const [accounts, transfers, checkpoints] = await Promise.all([
    database.get<Account>('accounts').query(Q.where('is_default', false)).fetchCount(),
    database.get('transfers').query().fetchCount(),
    database.get('checkpoints').query().fetchCount(),
  ]);
  return [
    {kind: 'accounts', count: accounts},
    {kind: 'transfers', count: transfers},
    {kind: 'checkpoints', count: checkpoints},
  ];
};

export const accountsPart: ProDataPart = {
  key: 'accounts',
  count: async () => (await countsByKind()).reduce((sum, {count}) => sum + count, 0),
  countByKind: countsByKind,
  planRemoval: async plan => {
    const defaults = await defaultsByUser();
    for (const [userId, defaultId] of defaults) {
      const elsewhere = [Q.where('user_id', userId), Q.where('account_id', Q.notEq(defaultId))];
      const [expenses, incomes, refunds] = await Promise.all([
        database
          .get<Expense>('expenses')
          .query(...elsewhere)
          .fetch(),
        database
          .get<Income>('incomes')
          .query(...elsewhere)
          .fetch(),
        database
          .get<Refund>('refunds')
          .query(...elsewhere)
          .fetch(),
      ]);
      for (const row of [...expenses, ...incomes, ...refunds]) {
        plan.update(row, moved => {
          moved.accountId = defaultId;
        });
      }
      const others = await database
        .get<Account>('accounts')
        .query(Q.where('user_id', userId), Q.where('id', Q.notEq(defaultId)))
        .fetch();
      others.forEach(account => plan.destroy(account));
    }
    // A user with no default account (never made by the app) keeps their accounts: there is nowhere to move entries to.
    // Debts move to the default as entries do: a debt row always names an account (audit 2026-11-29 H1).
    for (const [userId, defaultId] of defaults) {
      const debts = await database
        .get<Debt>('debts')
        .query(Q.where('user_id', userId), Q.or(Q.where('account_id', Q.notEq(defaultId)), Q.where('account_id', null)))
        .fetch();
      for (const debt of debts) {
        plan.update(debt, moved => {
          moved.accountId = defaultId;
        });
      }
    }
    const [transfers, checkpoints] = await Promise.all([
      database.get('transfers').query().fetch(),
      database.get('checkpoints').query().fetch(),
    ]);
    [...transfers, ...checkpoints].forEach(row => plan.destroy(row));
  },
};
