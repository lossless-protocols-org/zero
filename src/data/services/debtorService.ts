import {Q} from '@nozbe/watermelondb';
import {nanoid} from 'nanoid';
import {database} from '../database/database';
import {Debtor} from '../database/models/Debtor';
import {Debt} from '../database/models/Debt';
import {sanitizeString, DEFAULTS} from '../../domain/sanitize';
import {assertUserId} from './assertUserId';
import {isRecordNotFound} from './recordNotFound';
import type {DebtorData} from '../../domain/types';
export type {DebtorData};

/**
 * Creates a new debtor
 */
export const createDebtor = async (
  title: string,
  userId: string,
  icon: string | null,
  type: string,
  color: string | null,
): Promise<string> => {
  assertUserId(userId, 'debtor');
  const id = nanoid(24);
  await database.write(async () => {
    await database.get<Debtor>('debtors').create(debtor => {
      debtor._raw.id = id;
      debtor.title = title;
      debtor.type = type;
      debtor.debtorStatus = true;
      debtor.userId = userId;
      // Always assign string values for consistent Hidden Class shape
      debtor.icon = sanitizeString(icon, DEFAULTS.icon);
      debtor.color = sanitizeString(color, DEFAULTS.color);
    });
  });
  return id;
};

/**
 * A person of this name is already listed (the free Add debtor form's rule:
 * backups name a person by title, so two active "Ravi"s would merge on
 * restore). The form checks first; this is the backstop.
 */
const sameTitle = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export class DebtorNameTakenError extends Error {
  constructor() {
    super('Debtor rule broken: nameTaken');
    this.name = 'DebtorNameTakenError';
  }
}

/**
 * Adds a person from Pro's Add to Debts (audit 2026-11-29, owner answer 1:
 * a person is a `debtors` row, never an account, so Free lists them and
 * "Remove Pro data" never touches them). Only a name and a heading, as 2.8's
 * Add person: what stands between you is then recorded as lends and borrows
 * on the person's screen, dated when it happened, through the account it
 * came from. Refused (nothing written) when an active person has the name,
 * ignoring case and outer spaces (DebtorNameTakenError).
 * @returns The new person's id.
 */
export const createPerson = async (
  userId: string,
  person: {title: string; type: string; icon: string | null; color: string | null},
): Promise<string> => {
  assertUserId(userId, 'debtor');
  const title = person.title.trim();
  const id = nanoid(24);
  await database.write(async () => {
    const active = await database
      .get<Debtor>('debtors')
      .query(Q.where('user_id', userId), Q.where('debtor_status', true))
      .fetch();
    if (active.some(debtor => debtor.title.trim().toLowerCase() === title.toLowerCase())) {
      throw new DebtorNameTakenError();
    }
    await database.get<Debtor>('debtors').create(d => {
      d._raw.id = id;
      d.title = title;
      d.type = person.type;
      d.debtorStatus = true;
      d.userId = userId;
      d.icon = sanitizeString(person.icon, DEFAULTS.icon);
      d.color = sanitizeString(person.color, DEFAULTS.color);
    });
  });
  return id;
};

/**
 * A person any of whose rows still stands (thesis P7: a name is removed only
 * when no entry names it). Every row of a person moves one of the user's
 * accounts: the one it names, or the default account when it names none
 * (design §19 G2 reading (a)), so deleting the person with their rows would
 * change balances without a word (§19 G15). Delete their rows first.
 */
export class DebtorInUseError extends Error {
  constructor() {
    super('Debtor rule broken: hasRows');
    this.name = 'DebtorInUseError';
  }
}

/**
 * Permanently deletes a person who has no rows. Refused (DebtorInUseError,
 * nothing deleted) while any row of theirs exists, whether or not it names
 * an account (§19 G2, G15; thesis P7).
 */
export const deleteDebtorById = async (debtorId: string): Promise<void> => {
  await database.write(async () => {
    const debtor = await database.get<Debtor>('debtors').find(debtorId);
    const rows = await database.get<Debt>('debts').query(Q.where('debtor_id', debtorId)).fetchCount();
    if (rows > 0) {
      throw new DebtorInUseError();
    }
    await debtor.destroyPermanently();
  });
};

/**
 * Updates a debtor by ID. A new name that another active person holds, ignoring case and outer
 * spaces, is refused and nothing is written (DebtorNameTakenError).
 */
export const updateDebtorById = async (
  debtorId: string,
  newTitle?: string,
  newType?: string,
  newIcon?: string,
  newColor?: string,
): Promise<void> => {
  await database.write(async () => {
    const debtor = await database.get<Debtor>('debtors').find(debtorId);
    // The same rule as createPerson (launch item A-10): backups name a person by title, so two
    // active people of one name would merge on restore. Keeping one's own name is never refused.
    if (newTitle !== undefined && !sameTitle(newTitle, debtor.title)) {
      const active = await database
        .get<Debtor>('debtors')
        .query(Q.where('user_id', debtor.userId), Q.where('debtor_status', true))
        .fetch();
      if (active.some(other => other.id !== debtorId && sameTitle(other.title, newTitle))) {
        throw new DebtorNameTakenError();
      }
    }
    await debtor.update(d => {
      if (newTitle !== undefined) {
        d.title = newTitle;
      }
      if (newType !== undefined) {
        d.type = newType;
      }
      if (newIcon !== undefined) {
        d.icon = sanitizeString(newIcon, DEFAULTS.icon);
      }
      if (newColor !== undefined) {
        d.color = sanitizeString(newColor, DEFAULTS.color);
      }
    });
  });
};

/**
 * Gets all debtors by user ID
 */
export const getAllDebtorsByUserId = async (userId: string): Promise<DebtorData[]> => {
  const debtors = await database.get<Debtor>('debtors').query(Q.where('user_id', userId)).fetch();
  return debtors.map(d => ({
    id: d.id,
    title: d.title,
    type: d.type,
    debtorStatus: d.debtorStatus,
    userId: d.userId,
    icon: sanitizeString(d.icon, DEFAULTS.icon),
    color: sanitizeString(d.color, DEFAULTS.color),
  }));
};

/**
 * Gets a debtor by ID
 */
export const getDebtorByDebtorId = async (debtorId: string): Promise<DebtorData | null> => {
  let debtor: Debtor;
  try {
    debtor = await database.get<Debtor>('debtors').find(debtorId);
  } catch (error) {
    // "not found" is a legitimate answer (a debtor deleted while its screen
    // was open). Anything else is a database failure and must not be read as
    // "not found" (M6, v2.7.1); the caller's thunk rejection logs it.
    // WatermelonDB 0.28 has no typed not-found error; Collection._fetchRecord
    // throws exactly this invariant text, so nothing else can match it.
    if (isRecordNotFound(error)) {
      return null;
    }
    throw error;
  }
  return {
    id: debtor.id,
    title: debtor.title,
    type: debtor.type,
    debtorStatus: debtor.debtorStatus,
    userId: debtor.userId,
    icon: sanitizeString(debtor.icon, DEFAULTS.icon),
    color: sanitizeString(debtor.color, DEFAULTS.color),
  };
};
