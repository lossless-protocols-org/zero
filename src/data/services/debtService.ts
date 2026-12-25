import {Q, type Model} from '@nozbe/watermelondb';
import {database} from '../database/database';
import {Debt} from '../database/models/Debt';
import type {Debtor} from '../database/models/Debtor';
import {assertUserId} from './assertUserId';
import {assertEntryAccount, assertPayingAccount, isUsersActiveAccount, resolveDefaultAccount} from './accountService';
import {assertExpenseEditKeepsRefunds, prepareDestroyRefundsOf} from './refundService';
import {findFlowOf} from './settlementPair';
import {normalizeDebtType} from '../../domain/debtType';
import {isLocalIsoDate, toDayKey, todayIsoDay} from '../../domain/dates';
import {toMoneyUnits} from '../../domain/money';
import type {DebtData, DebtType} from '../../domain/types';
export type {DebtData};

const toDebtData = (d: Debt): DebtData => ({
  id: d.id,
  description: d.description,
  amount: d.amount,
  debtorId: d.debtorId,
  userId: d.userId,
  date: d.date,
  type: normalizeDebtType(d.type),
  accountId: d.accountId || null,
  flowId: d.flowId || null,
});

/** One debt, or null when the id no longer exists (M19). */
export const getDebtById = async (debtId: string): Promise<DebtData | null> => {
  const [debt] = await database.get<Debt>('debts').query(Q.where('id', debtId)).fetch();
  return debt ? toDebtData(debt) : null;
};

/**
 * A debt moved to an account that is not the user's own, or is archived. The form offers only active ones.
 * @internal The form shows its usual "couldn't save"; tests check the class.
 */
export class DebtAccountError extends Error {
  constructor() {
    super('Debt rule broken: notTheUsersAccount');
    this.name = 'DebtAccountError';
  }
}

/** The rule a debt write broke. The forms check first; this is the backstop (design §19 G12, G13; audit 7a). */
type DebtRule = 'amountNotPositive' | 'dateMalformed' | 'dateInFuture' | 'noSuchPerson';

/** @internal The forms show their usual "couldn't save"; tests check the class and its rule. */
export class DebtRuleError extends Error {
  readonly rule: DebtRule;
  constructor(rule: DebtRule) {
    super(`Debt rule broken: ${rule}`);
    this.name = 'DebtRuleError';
    this.rule = rule;
  }
}

/**
 * The debt forms' rules for the fields given: an amount above zero (thesis
 * R1), and a stored local date on or before today (the date picker's latest
 * day; any time today is allowed). A field left out is not checked.
 */
const assertDebtFields = ({amount, date}: {amount?: number; date?: string}): void => {
  if (amount !== undefined && (!Number.isFinite(amount) || toMoneyUnits(amount) <= 0)) {
    throw new DebtRuleError('amountNotPositive');
  }
  if (date !== undefined) {
    if (!isLocalIsoDate(date)) {
      throw new DebtRuleError('dateMalformed');
    }
    if (toDayKey(date) > todayIsoDay()) {
      throw new DebtRuleError('dateInFuture');
    }
  }
};

/**
 * Creates a new debt, for one of the user's people, of an amount above zero,
 * dated no later than today (DebtRuleError otherwise). `accountId` (3.0) is the account the money moved
 * through; without one it is the user's default account at this moment,
 * stored on the row (audit 2026-11-29 H1, owner answer 2): every entry has
 * two names, and a later change of default moves nothing already written.
 */
export const createDebt = async (
  userId: string,
  amount: number,
  description: string,
  debtorId: string,
  date: string,
  type: DebtType,
  {accountId = null}: {accountId?: string | null} = {},
): Promise<string> => {
  assertUserId(userId, 'debt');
  assertDebtFields({amount, date});
  let debtId = '';
  await database.write(async () => {
    const people = await database
      .get<Debtor>('debtors')
      .query(Q.where('id', debtorId), Q.where('user_id', userId))
      .fetchCount();
    if (people === 0) {
      throw new DebtRuleError('noSuchPerson');
    }
    // A new debt moves money only through an active account (an archived one takes no new money).
    if (accountId !== null && !(await isUsersActiveAccount(userId, accountId))) {
      throw new DebtAccountError();
    }
    const {accountId: through, prepared} =
      accountId === null ? await resolveDefaultAccount(userId) : {accountId, prepared: []};
    // Uses WatermelonDB auto-generated ID (library default). This is intentional;
    // other services use nanoid(24) for historical reasons. Both are valid.
    const debt = database.get<Debt>('debts').prepareCreate(d => {
      d.description = description;
      d.amount = amount;
      d.debtorId = debtorId;
      d.userId = userId;
      d.date = date;
      d.type = type;
      d.accountId = through;
    });
    await database.batch(...prepared, debt);
    debtId = debt.id;
  });
  return debtId;
};

/**
 * Updates a debt by ID: the fields given and no other (L6).
 * `newAccountId` (3.0): an active account of the user's, or null for none
 * named, which stores the default account of this moment (H1); omitted, the
 * account is untouched. Keeping the account it has is always allowed.
 */
export const updateDebtById = async (
  debtId: string,
  newAmount?: number,
  newDescription?: string,
  newDate?: string,
  newType?: DebtType,
  newAccountId?: string | null,
): Promise<void> => {
  assertDebtFields({amount: newAmount, date: newDate});
  await database.write(async () => {
    const debt = await database.get<Debt>('debts').find(debtId);
    if (
      newAccountId !== undefined &&
      newAccountId !== null &&
      newAccountId !== debt.accountId &&
      !(await isUsersActiveAccount(debt.userId, newAccountId))
    ) {
      throw new DebtAccountError();
    }
    const {accountId: through, prepared} =
      newAccountId === null ? await resolveDefaultAccount(debt.userId) : {accountId: newAccountId, prepared: []};
    // D-M: a let-go settlement's expense or money in moves with it (amount, date, account), or nothing does.
    const flow = await findFlowOf(debt);
    const pairedUpdate: Model[] = [];
    if (flow !== null && (newAmount !== undefined || newDate !== undefined || through !== undefined)) {
      const amount = newAmount ?? debt.amount;
      const date = newDate ?? debt.date;
      if (flow.kind === 'expense') {
        const expense = flow.row;
        if (through !== undefined) {
          await assertPayingAccount(debt.userId, through, expense.accountId);
        }
        await assertExpenseEditKeepsRefunds(expense.id, {amount, date});
        pairedUpdate.push(
          expense.prepareUpdate(e => {
            e.amount = amount;
            e.date = date;
            if (through !== undefined) {
              e.accountId = through;
            }
          }),
        );
      } else {
        const income = flow.row;
        if (through !== undefined) {
          await assertEntryAccount(debt.userId, through, income.accountId);
        }
        pairedUpdate.push(
          income.prepareUpdate(i => {
            i.amount = amount;
            // Money in is a day: the debt row's time of day is not carried.
            i.date = toDayKey(date);
            if (through !== undefined) {
              i.accountId = through;
            }
          }),
        );
      }
    }
    const updated = debt.prepareUpdate(d => {
      if (through !== undefined) {
        d.accountId = through;
      }
      if (newDescription !== undefined) {
        d.description = newDescription;
      }
      if (newAmount !== undefined) {
        d.amount = newAmount;
      }
      if (newDate !== undefined) {
        d.date = newDate;
      }
      if (newType !== undefined) {
        d.type = newType;
      }
    });
    await database.batch(...prepared, updated, ...pairedUpdate);
  });
};

/**
 * Deletes a debt by ID. A let-go settlement row takes its expense (with any
 * refunds) or money in with it, in the same batch (D-M): the forgiven amount
 * is never left counted once in the person and again in Spent or Money in.
 */
export const deleteDebtById = async (debtId: string): Promise<void> => {
  await database.write(async () => {
    const debt = await database.get<Debt>('debts').find(debtId);
    const flow = await findFlowOf(debt);
    const paired =
      flow === null
        ? []
        : flow.kind === 'expense'
          ? [...(await prepareDestroyRefundsOf(flow.row.id)), flow.row.prepareDestroyPermanently()]
          : [flow.row.prepareDestroyPermanently()];
    await database.batch(...paired, debt.prepareDestroyPermanently());
  });
};

/**
 * Gets all debts by user ID
 */
export const getAllDebtsByUserId = async (userId: string): Promise<DebtData[]> => {
  const debts = await database.get<Debt>('debts').query(Q.where('user_id', userId)).fetch();
  return debts.map(toDebtData);
};

/**
 * Gets all debts by user ID and debtor ID
 */
export const getAllDebtsByUserIdAndDebtorId = async (userId: string, debtorId: string): Promise<DebtData[]> => {
  const debts = await database
    .get<Debt>('debts')
    .query(Q.where('user_id', userId), Q.where('debtor_id', debtorId))
    .fetch();
  return debts.map(toDebtData);
};
