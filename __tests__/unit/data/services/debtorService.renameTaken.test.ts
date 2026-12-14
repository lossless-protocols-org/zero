/**
 * Launch item A-10 (4): a person cannot be renamed to a name another active person holds. A
 * backup names a person by title, so two active people of one name become one at the next restore.
 * `createPerson` refused this already; `updateDebtorById` did not.
 */
import {DebtorNameTakenError, updateDebtorById} from '../../../../src/data/services/debtorService';
import {seedAccounts, type AccountsSeed} from '../../../harness/accountsSeed';
import {createDebtor, getDebtorByDebtorId} from '../../../harness/services';

let seed: AccountsSeed;
let ravi = '';
let mira = '';
beforeEach(async () => {
  seed = await seedAccounts();
  ravi = await createDebtor('Ravi', seed.userId, 'user', 'Person', '#111111');
  mira = await createDebtor('Mira', seed.userId, 'user', 'Person', '#222222');
});

const titleOf = async (id: string) => (await getDebtorByDebtorId(id))?.title;

describe('updateDebtorById and a name another person holds', () => {
  it('refuses the name, ignoring case and outer spaces, and changes nothing', async () => {
    await expect(updateDebtorById(mira, 'Ravi', 'Family')).rejects.toBeInstanceOf(DebtorNameTakenError);
    await expect(updateDebtorById(mira, '  rAVI ')).rejects.toBeInstanceOf(DebtorNameTakenError);
    expect(await titleOf(mira)).toBe('Mira');
    expect((await getDebtorByDebtorId(mira))?.type).toBe('Person');
  });

  it('lets a person keep their own name, change its case, and take a free name', async () => {
    await updateDebtorById(ravi, 'Ravi', 'Family');
    await updateDebtorById(ravi, 'RAVI');
    expect(await titleOf(ravi)).toBe('RAVI');
    await updateDebtorById(mira, 'Mira K');
    expect(await titleOf(mira)).toBe('Mira K');
  });

  it('an edit that leaves the name alone is never refused', async () => {
    await updateDebtorById(mira, undefined, 'Family', 'star', '#333333');
    expect((await getDebtorByDebtorId(mira))?.type).toBe('Family');
  });
});
