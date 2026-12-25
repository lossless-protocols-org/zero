import {Q} from '@nozbe/watermelondb';
import {database} from '../database/database';
import type {Debt} from '../database/models/Debt';
import type {Debtor} from '../database/models/Debtor';
import type {Expense} from '../database/models/Expense';
import type {Income} from '../database/models/Income';
import {assertUserId} from './assertUserId';
import {isUsersActiveAccount, resolveDefaultAccount} from './accountService';
import {isUsersCategoryOfKind} from './categoryKind';
import {dayRangeClauses} from './expenseDateRange';
import {BORROW, LEND, isBorrowType} from '../../domain/debtType';
import {personBalanceUnits} from '../../domain/accounts';
import {toMoneyUnits} from '../../domain/money';
import {todayIsoDay, toDayKey} from '../../domain/dates';
import type {IsoDay} from '../../domain/types';

/** The rule a settle-up broke. The form checks first; this is the backstop. */
export type SettleRule = 'amountNotPositive' | 'moreThanStands' | 'nothingToSettle' | 'notACategory' | 'notAnAccount';

export class SettleRuleError extends Error {
  readonly rule: SettleRule;
  constructor(rule: SettleRule) {
    super(`Settle rule broken: ${rule}`);
    this.name = 'SettleRuleError';
    this.rule = rule;
  }
}

/**
 * How a debt with a person ended (board a-settle): they paid, or you paid
 * ('paidBack'); or it was let go ('letGo').
 */
export type SettleWay = 'paidBack' | 'letGo';

export interface SettleInput {
  debtorId: string;
  amount: number;
  /** The row's date and time, as debts store it ('YYYY-MM-DDTHH:mm:ss'). */
  date: string;
  way: SettleWay;
  /** paidBack: the account the money went through; null: none named, the default of this moment is stored (H1). */
  accountId?: string | null;
  /** letGo: an expense category when they owe you, an income category when you owe them. */
  categoryId?: string;
  /** Stored on the debt row (the caller's settle-up words, stored in English, M32). */
  description: string;
  /** letGo: the title of the expense or the note of the money in (the person's name). */
  title: string;
}

/**
 * Settles all or part of what stands between the user and a person, in one
 * batch (design §19 G3; the build brief's settle-up):
 * - paidBack: one debt row of the opposite way through the chosen account,
 *   a move (thesis F1): net worth, Spent and Money in do not change.
 * - letGo: forgiven (thesis section 10, "forgive 2,000"). One debt row
 *   through the default account, and on the default account one expense
 *   (they owed you: Spent rises, net worth falls) or one money in (you owed
 *   them: Money in rises, net worth rises) under the chosen category. The
 *   person moves by the amount, the default account nets to nothing. The
 *   debt row names the expense or money in (`flowId`, ruling D-M).
 * Refused (SettleRuleError, nothing written) when nothing stands between
 * you, when the amount is not above zero or is more than stands, or when the
 * account or category is not one the user can use.
 * What stands is counted to the end of `today`, as the person's screen and
 * the settle form count it: a row dated later is not part of it yet.
 */
export const settlePerson = async (
  userId: string,
  input: SettleInput,
  today: IsoDay = todayIsoDay(),
): Promise<void> => {
  assertUserId(userId, 'debt');
  const units = Number.isFinite(input.amount) ? toMoneyUnits(input.amount) : 0;
  if (units <= 0) {
    throw new SettleRuleError('amountNotPositive');
  }
  await database.write(async () => {
    const person = await database.get<Debtor>('debtors').find(input.debtorId);
    const rows = await database
      .get<Debt>('debts')
      // The same day limit the person's balance is read with (netWorthService), so the two agree.
      .query(Q.where('user_id', userId), Q.where('debtor_id', person.id), ...dayRangeClauses(null, today))
      .fetch();
    // Above zero they owe you; below zero you owe them (design §2.1 PersonBalance).
    const stands = personBalanceUnits(
      rows.map(row => ({units: toMoneyUnits(row.amount), borrow: isBorrowType(row.type)})),
    );
    if (stands === 0) {
      throw new SettleRuleError('nothingToSettle');
    }
    if (units > Math.abs(stands)) {
      throw new SettleRuleError('moreThanStands');
    }
    const theyOwe = stands > 0;
    // The row that brings them towards zero: a borrowing lowers what they owe you, a lending what you owe them.
    const type = theyOwe ? BORROW : LEND;

    if (input.way === 'paidBack') {
      const named = input.accountId ?? null;
      if (named !== null && !(await isUsersActiveAccount(userId, named))) {
        throw new SettleRuleError('notAnAccount');
      }
      // None named: the default account of this moment, stored on the row (H1).
      const {accountId, prepared} =
        named === null ? await resolveDefaultAccount(userId) : {accountId: named, prepared: []};
      const debt = database.get<Debt>('debts').prepareCreate(d => {
        d.description = input.description;
        d.amount = input.amount;
        d.debtorId = person.id;
        d.userId = userId;
        d.date = input.date;
        d.type = type;
        d.accountId = accountId;
      });
      await database.batch(...prepared, debt);
      return;
    }

    const categoryId = input.categoryId ?? '';
    if (!(await isUsersCategoryOfKind(userId, categoryId, theyOwe ? 'expense' : 'income'))) {
      throw new SettleRuleError('notACategory');
    }
    const {accountId, prepared} = await resolveDefaultAccount(userId);
    const flow = theyOwe
      ? database.get<Expense>('expenses').prepareCreate(e => {
          e.title = input.title;
          e.amount = input.amount;
          e.description = '';
          e.categoryId = categoryId;
          e.userId = userId;
          e.date = input.date;
          e.accountId = accountId;
        })
      : database.get<Income>('incomes').prepareCreate(i => {
          i.userId = userId;
          i.categoryId = categoryId;
          i.accountId = accountId;
          i.amount = input.amount;
          i.date = toDayKey(input.date);
          i.note = input.title;
        });
    const debt = database.get<Debt>('debts').prepareCreate(d => {
      d.description = input.description;
      d.amount = input.amount;
      d.debtorId = person.id;
      d.userId = userId;
      d.date = input.date;
      d.type = type;
      d.accountId = accountId;
      // D-M: the pair is one fact; an edit or delete of either moves both (settlementPair.ts).
      d.flowId = flow.id;
    });
    await database.batch(...prepared, debt, flow);
  });
};
