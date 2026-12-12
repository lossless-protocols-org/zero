import {Q} from '@nozbe/watermelondb';
import {database} from '../database/database';
import type {Debt} from '../database/models/Debt';
import type {Expense} from '../database/models/Expense';
import type {Income} from '../database/models/Income';

/**
 * A let-go settlement (owner ruling D-M, NEW-1) is two rows written in one
 * batch: the debt row ("Settled up") and an expense (they owed you) or a
 * money in (you owed them). The debt row names the other in `flow_id`. They
 * are one fact, so the services move them together: an edit of either moves
 * the other's amount, date and account, and a delete of either deletes both,
 * in the same write. A link whose other row is gone reads as no link.
 */

/** The expense or money in a let-go settlement row was written with. */
export type PairedFlow = {kind: 'expense'; row: Expense} | {kind: 'income'; row: Income};

/** The flow paired with this debt row, or null: any other debt row, or a pair already gone. */
export const findFlowOf = async (debt: Debt): Promise<PairedFlow | null> => {
  const id = debt.flowId;
  if (!id) {
    return null;
  }
  const [expense] = await database.get<Expense>('expenses').query(Q.where('id', id)).fetch();
  if (expense) {
    return {kind: 'expense', row: expense};
  }
  const [income] = await database.get<Income>('incomes').query(Q.where('id', id)).fetch();
  return income ? {kind: 'income', row: income} : null;
};

/** The let-go settlement row written with this expense or money in, or null. */
export const findSettlementOf = async (flowId: string): Promise<Debt | null> => {
  const [debt] = await database.get<Debt>('debts').query(Q.where('flow_id', flowId)).fetch();
  return debt ?? null;
};

/** A debt row's date moved to a day (money in has no time of day): the row keeps its own time. */
export const debtDateOnDay = (debtDate: string, day: string): string => `${day}${debtDate.slice(10)}`;

/** The row an edit or delete of an entry also moves, as the confirm names it. */
export interface LinkedEntry {
  kind: 'debt' | 'expense' | 'income';
  id: string;
  /** An expense's title, a money in's note (both the person's name as written), a debt row's description. */
  title: string;
  amount: number;
}

/** The row paired with this one by a let-go settlement, or null when it has none. */
export const getLinkedEntry = async (entry: {kind: LinkedEntry['kind']; id: string}): Promise<LinkedEntry | null> => {
  if (entry.kind !== 'debt') {
    const debt = await findSettlementOf(entry.id);
    return debt ? {kind: 'debt', id: debt.id, title: debt.description, amount: debt.amount} : null;
  }
  const [debt] = await database.get<Debt>('debts').query(Q.where('id', entry.id)).fetch();
  const flow = debt ? await findFlowOf(debt) : null;
  if (flow === null) {
    return null;
  }
  return flow.kind === 'expense'
    ? {kind: 'expense', id: flow.row.id, title: flow.row.title, amount: flow.row.amount}
    : {kind: 'income', id: flow.row.id, title: flow.row.note, amount: flow.row.amount};
};
