import {Q} from '@nozbe/watermelondb';
import {database} from '../database/database';
import {Checkpoint} from '../database/models/Checkpoint';
import {assertUserId} from './assertUserId';
import {getAccountById, isUsersAccount} from './accountService';
import {getAccountBalance, getAccountCounts, getAccountPeriod} from './netWorthService';
import {afterCheckSumsAt} from './positionSums';
import {madeAfterWindow} from '../../domain/positions';
import {checkpointKindFor} from '../../domain/accounts';
import {fromMoneyUnits, toMoneyUnits} from '../../domain/money';
import {isCalendarDay, shiftIsoDay} from '../../domain/dates';
import {MAX_AMOUNT, MAX_TEXT} from '../../domain/limits';
import type {CheckpointKind, IsoDay} from '../../domain/types';

/**
 * An account's balance on a day, as the user read it (schema v6, 3.0): the
 * anchor balances after it are computed from (ZERO_SYSTEM_DESIGN.md §4.4).
 * It never changes another row. Reconciling is `previewCheckpoint` then
 * `acceptCheckpoint`; balances read it (netWorthService).
 */

type CheckpointRule = 'notADay' | 'notTheUsersAccount' | 'notAnAmount' | 'notAKind' | 'noteTooLong';

/**
 * A write refused because it would store an invalid checkpoint. The UI maps `rule` to copy.
 * @internal The reconcile screen arrives with plan P8; the tests use it now.
 */
export class CheckpointRuleError extends Error {
  readonly rule: CheckpointRule;
  constructor(rule: CheckpointRule) {
    super(`Checkpoint rule broken: ${rule}`);
    this.name = 'CheckpointRuleError';
    this.rule = rule;
  }
}

const KINDS: readonly CheckpointKind[] = ['revaluation', 'adjustment'];

interface CheckpointFields {
  accountId: string;
  balance: number;
  date: string;
  gap: number;
  kind: string;
  note: string;
}

/** Within the backup's own bound either way (domain/limits): a row past it would stop every later export. */
const isAmount = (value: number): boolean => Number.isFinite(value) && Math.abs(value) <= MAX_AMOUNT;

const assertCheckpointFields = async (userId: string, fields: CheckpointFields): Promise<void> => {
  if (!isCalendarDay(fields.date)) {
    throw new CheckpointRuleError('notADay');
  }
  // A balance may be negative (a card); it may not be NaN, infinite or absurd.
  if (!isAmount(fields.balance) || !isAmount(fields.gap)) {
    throw new CheckpointRuleError('notAnAmount');
  }
  if (!KINDS.includes(fields.kind as CheckpointKind)) {
    throw new CheckpointRuleError('notAKind');
  }
  if (fields.note.length > MAX_TEXT) {
    throw new CheckpointRuleError('noteTooLong');
  }
  if (!(await isUsersAccount(userId, fields.accountId))) {
    throw new CheckpointRuleError('notTheUsersAccount');
  }
};

/**
 * Records a checkpoint.
 * @internal The reconcile screen arrives with plan P8; the tests use it now.
 */
export const createCheckpoint = async (
  userId: string,
  input: {accountId: string; balance: number; date: IsoDay; gap: number; kind: CheckpointKind; note: string},
): Promise<string> => {
  assertUserId(userId, 'checkpoint');
  let id = '';
  await database.write(async () => {
    await assertCheckpointFields(userId, input);
    const checkpoint = await database.get<Checkpoint>('checkpoints').create(c => {
      c.userId = userId;
      c.accountId = input.accountId;
      c.balance = input.balance;
      c.date = input.date;
      c.gap = input.gap;
      c.kind = input.kind;
      c.note = input.note;
    });
    id = checkpoint.id;
  });
  return id;
};

/**
 * Changes the fields given and no other (law L6). The result must still be a valid checkpoint.
 * @internal The reconcile screen arrives with plan P8; the tests use it now.
 */
export const updateCheckpoint = async (
  checkpointId: string,
  patch: {accountId?: string; balance?: number; date?: IsoDay; gap?: number; kind?: CheckpointKind; note?: string},
): Promise<void> => {
  await database.write(async () => {
    const checkpoint = await database.get<Checkpoint>('checkpoints').find(checkpointId);
    await assertCheckpointFields(checkpoint.userId, {
      accountId: patch.accountId ?? checkpoint.accountId,
      balance: patch.balance ?? checkpoint.balance,
      date: patch.date ?? checkpoint.date,
      gap: patch.gap ?? checkpoint.gap,
      kind: patch.kind ?? checkpoint.kind,
      note: patch.note ?? checkpoint.note,
    });
    await checkpoint.update(c => {
      if (patch.accountId !== undefined) {
        c.accountId = patch.accountId;
      }
      if (patch.balance !== undefined) {
        c.balance = patch.balance;
      }
      if (patch.date !== undefined) {
        c.date = patch.date;
      }
      if (patch.gap !== undefined) {
        c.gap = patch.gap;
      }
      if (patch.kind !== undefined) {
        c.kind = patch.kind;
      }
      if (patch.note !== undefined) {
        c.note = patch.note;
      }
    });
  });
};

/** One checkpoint of the user's as Check balance opens it to edit (A1); null when it is gone or not theirs. */
export const getCheckpoint = async (
  userId: string,
  checkpointId: string,
): Promise<{id: string; accountId: string; balance: number; date: string} | null> => {
  const [found] = await database
    .get<Checkpoint>('checkpoints')
    .query(Q.where('id', checkpointId), Q.where('user_id', userId))
    .fetch();
  return found ? {id: found.id, accountId: found.accountId, balance: found.balance, date: found.date} : null;
};

/**
 * Check balance opened on a check to edit it (A1): the same check takes the
 * new count and day, in one write, and its gap is worked out again as
 * acceptCheckpoint does, against the rows as they are then. Moved to its new
 * day first, so the gap leaves this check out (a count sets its own day aside).
 */
export const reviseCheckpoint = async (
  userId: string,
  checkpointId: string,
  input: {balance: number; date: IsoDay},
): Promise<{gap: number}> => {
  assertUserId(userId, 'checkpoint');
  let gap = 0;
  await database.write(async () => {
    const checkpoint = await database.get<Checkpoint>('checkpoints').find(checkpointId);
    if (checkpoint.userId !== userId) {
      throw new CheckpointRuleError('notTheUsersAccount');
    }
    const base = {accountId: checkpoint.accountId, note: checkpoint.note, kind: checkpoint.kind};
    await assertCheckpointFields(userId, {...base, balance: input.balance, date: input.date, gap: 0});
    await checkpoint.update(c => {
      c.balance = input.balance;
      c.date = input.date;
    });
    const preview = await previewIn(
      userId,
      checkpoint.accountId,
      input.balance,
      input.date,
      checkpoint.createdAt.getTime(),
    );
    const fields = {
      ...base,
      balance: input.balance,
      date: input.date,
      gap: preview.gap,
      kind: checkpointKindFor(preview.type),
    };
    await assertCheckpointFields(userId, fields);
    await checkpoint.update(c => {
      c.gap = fields.gap;
      c.kind = fields.kind;
    });
    gap = preview.gap;
  });
  return {gap};
};

/** Deletes a checkpoint: the account's balance after it is read from the anchor before it again. */
export const deleteCheckpoint = async (checkpointId: string): Promise<void> => {
  await database.write(async () => {
    const checkpoint = await database.get<Checkpoint>('checkpoints').find(checkpointId);
    await checkpoint.destroyPermanently();
  });
};

/**
 * What reconciling would record (thesis Rule 3): the count's own gap, the
 * counted balance less `derived`, the balance the entries give at the end of
 * the day leaving out the day's other counts (this one sets them aside, and
 * a count set aside has no gap). A count with no standing count before it on
 * an account with an "as of" count becomes the starting count: its gap is
 * Opening's, so it records none (`starting`), `derived` is the balance the
 * record gives that day, and a later count finds the difference.
 */
export interface CheckpointPreview {
  derived: number;
  gap: number;
  /** Set only when the count becomes the account's starting count. */
  starting?: true;
}

/**
 * Ruling A1: a check opened to edit keeps when it was made, so the rows of its
 * day made after it still count after it and are not in its gap. A new check
 * is made now, after every row, so it has none.
 */
const madeAfterUnits = async (userId: string, accountId: string, date: IsoDay, createdAt: number | null) => {
  const window = createdAt === null ? null : madeAfterWindow({date, createdAt});
  return window ? ((await afterCheckSumsAt(userId, accountId, [window]))[0] ?? 0) : 0;
};

const previewIn = async (
  userId: string,
  accountId: string,
  balance: number,
  date: IsoDay,
  revisedCreatedAt: number | null = null,
) => {
  // First: it throws when the account is not the user's.
  const account = await getAccountBalance(userId, accountId, date);
  const opensOn = (await getAccountById(accountId))?.openingDate ?? null;
  if (opensOn !== null && opensOn >= date && !(await getAccountCounts(userId, accountId)).some(c => c.date < date)) {
    return {type: account.type, derived: account.balance, gap: 0, starting: true as const};
  }
  // The day's own change less the gaps of its counts: the balance its entries give at the end of it.
  const day = await getAccountPeriod(userId, accountId, shiftIsoDay(date, -1), date);
  const fromEntries =
    toMoneyUnits(day.end) -
    toMoneyUnits(day.adjustments) -
    toMoneyUnits(day.revaluations) -
    (await madeAfterUnits(userId, accountId, date, revisedCreatedAt));
  return {
    type: account.type,
    derived: fromMoneyUnits(fromEntries),
    gap: fromMoneyUnits(toMoneyUnits(balance) - fromEntries),
  };
};

/**
 * The balance zero works out for `date` when the check is made, and the gap to
 * `balance` (positive: more than zero thought). `checkpointId`: the check
 * being edited, which keeps when it was made (ruling A1).
 */
export const previewCheckpoint = async (
  userId: string,
  accountId: string,
  balance: number,
  date: IsoDay,
  checkpointId?: string,
): Promise<CheckpointPreview> => {
  const revised =
    checkpointId === undefined
      ? null
      : await database
          .get<Checkpoint>('checkpoints')
          .query(Q.where('id', checkpointId), Q.where('user_id', userId))
          .fetch();
  const createdAt = revised?.[0]?.createdAt.getTime() ?? null;
  const {derived, gap, starting} = await previewIn(userId, accountId, balance, date, createdAt);
  return starting ? {derived, gap, starting} : {derived, gap};
};

/**
 * Records what the user read as the account's balance at the end of `date`
 * (ZERO_3.0_PRO.md §5). The gap is worked out again inside the write, so it
 * is the gap against the rows as they are at that moment, and the kind
 * follows the account: a value change on an investment (R15), an adjustment
 * on any other. From then on the account's balance after that day starts here.
 */
export const acceptCheckpoint = async (
  userId: string,
  input: {accountId: string; balance: number; date: IsoDay; note: string},
): Promise<{id: string; gap: number}> => {
  assertUserId(userId, 'checkpoint');
  let result = {id: '', gap: 0};
  await database.write(async () => {
    if (!(await isUsersAccount(userId, input.accountId))) {
      throw new CheckpointRuleError('notTheUsersAccount');
    }
    const {type, gap} = await previewIn(userId, input.accountId, input.balance, input.date);
    const fields = {...input, gap, kind: checkpointKindFor(type)};
    await assertCheckpointFields(userId, fields);
    // Of two counts on one day the one made last stands (thesis "Count", R9), read from created_at.
    // Two saves within one millisecond would tie and leave the order to the random ids, so a new
    // count is stamped after every count already on its day.
    const sameDay = await database
      .get<Checkpoint>('checkpoints')
      .query(Q.where('account_id', fields.accountId), Q.where('date', fields.date))
      .fetch();
    const latestThatDay = Math.max(-Infinity, ...sameDay.map(c => c.createdAt.getTime()));
    const checkpoint = await database.get<Checkpoint>('checkpoints').create(c => {
      // WatermelonDB stamps created_at before the builder runs; `@readonly` guards the property, not the raw column.
      if (c.createdAt.getTime() <= latestThatDay) {
        c._setRaw('created_at', latestThatDay + 1);
      }
      c.userId = userId;
      c.accountId = fields.accountId;
      c.balance = fields.balance;
      c.date = fields.date;
      c.gap = fields.gap;
      c.kind = fields.kind;
      c.note = fields.note;
    });
    result = {id: checkpoint.id, gap};
  });
  return result;
};
