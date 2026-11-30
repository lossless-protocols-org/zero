/**
 * M6 (v2.7.1): `getDebtorByDebtorId` caught every error and returned null, so
 * a database failure read as "not found" and the debtor screen rendered an
 * empty header with nothing logged. Not-found still returns null; anything
 * else propagates (and is then logged by thunkRejectionMiddleware).
 * LokiJS harness as in importService.test.ts.
 *
 * Deleting a person (design §19 G15, thesis P7): refused while any of their
 * rows went through one of the user's accounts, since deleting those rows
 * would change that account's balance without a word. A person whose rows
 * name no account goes with their rows, in one batch.
 */
import {Q} from '@nozbe/watermelondb';
import {database} from '../../../../src/data/database/database';
import {createAccount} from '../../../../src/data/services/accountService';
import {
  createPerson,
  DebtorInUseError,
  DebtorNameTakenError,
  deleteDebtorById,
  getAllDebtorsByUserId,
} from '../../../../src/data/services/debtorService';
import {getAllDebtsByUserId} from '../../../../src/data/services/debtService';
import * as services from '../../../harness/services';
import {createDebtor, getDebtorByDebtorId} from '../../../harness/services';

// jest.mock above replaces the module; require keeps the import after the mock and the cast restores its static type.

describe('getDebtorByDebtorId', () => {
  it('returns the debtor when it exists and null when the id is unknown', async () => {
    const id = await createDebtor('Sam', 'u1', 'user', 'Person', '#444444');
    expect((await getDebtorByDebtorId(id))?.title).toBe('Sam');
    expect(await getDebtorByDebtorId('no-such-id')).toBeNull();
  });

  it('rethrows a database failure instead of reading it as "not found"', async () => {
    const collection = database.get('debtors');
    const spy = jest.spyOn(collection, 'find').mockRejectedValueOnce(new Error('disk I/O error'));
    try {
      await expect(getDebtorByDebtorId('any')).rejects.toThrow('disk I/O error');
    } finally {
      spy.mockRestore();
    }
  });
});

let userId = '';
let person = '';

const rowsOf = (debtorId: string) => database.get('debts').query(Q.where('debtor_id', debtorId)).fetchCount();

describe('deleteDebtorById', () => {
  beforeEach(async () => {
    await services.deleteAllData();
    userId = await services.createUser('Asha', '');
    person = await services.createDebtor('Yuva', userId, 'user', 'Friends', '#222222');
  });

  it('deletes a person with no rows', async () => {
    await deleteDebtorById(person);
    expect(await services.getDebtorByDebtorId(person)).toBeNull();
  });

  it('refuses a person whose rows name no account: they went through the default account (§19 G2)', async () => {
    await services.createDebt(userId, 500, 'Lunch', person, '2026-11-04T10:00:00', 'Lend');
    await expect(deleteDebtorById(person)).rejects.toBeInstanceOf(DebtorInUseError);
    expect(await services.getDebtorByDebtorId(person)).not.toBeNull();
    expect(await rowsOf(person)).toBe(1);
  });

  it('refuses a person settled to zero: their rows still moved an account (DEBT-3, thesis P7)', async () => {
    await services.createDebt(userId, 500, 'Lunch', person, '2026-11-04T10:00:00', 'Lend');
    await services.createDebt(userId, 500, 'Back', person, '2026-11-06T10:00:00', 'Borrow');
    await expect(deleteDebtorById(person)).rejects.toBeInstanceOf(DebtorInUseError);
    expect(await rowsOf(person)).toBe(2);
  });

  it('refuses while any row went through an account, and deletes nothing', async () => {
    const bank = await createAccount(userId, {
      name: 'SBI',
      type: 'bank',
      openingBalance: 0,
      openingDate: null,
      icon: '',
      color: '',
    });
    await services.createDebt(userId, 500, 'Lunch', person, '2026-11-04T10:00:00', 'Lend');
    await services.createDebt(userId, 900, 'Rent', person, '2026-11-05T10:00:00', 'Lend', {accountId: bank});
    await expect(deleteDebtorById(person)).rejects.toBeInstanceOf(DebtorInUseError);
    expect(await services.getDebtorByDebtorId(person)).not.toBeNull();
    expect(await rowsOf(person)).toBe(2);
  });
});

describe('createPerson (owner decision 1: a person added with Pro is a debtor, only a name and a heading)', () => {
  it('writes the person, trimmed, under the heading, and no debt row', async () => {
    const asha = await services.createUser('Asha', '');
    const id = await createPerson(asha, {title: '  Ravi ', type: 'Friends', icon: 'user', color: '#3A85B5'});
    expect((await getAllDebtorsByUserId(asha)).map(p => [p.id, p.title, p.type, p.debtorStatus])).toEqual([
      [id, 'Ravi', 'Friends', true],
    ]);
    expect(await getAllDebtsByUserId(asha)).toEqual([]);
  });

  it('refuses an active person of the same name, in any case and spacing; nothing is written', async () => {
    const asha = await services.createUser('Asha', '');
    await createDebtor('Ravi', asha, 'user', 'Friends', '');
    await expect(createPerson(asha, {title: ' RAVI', type: 'Family', icon: null, color: null})).rejects.toBeInstanceOf(
      DebtorNameTakenError,
    );
    expect((await getAllDebtorsByUserId(asha)).length).toBe(1);
  });
});
