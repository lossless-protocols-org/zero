/**
 * M17 (v2.7.1): debt `type` was a free string at every write site. Writers now
 * take `DebtType` ('Borrow' | 'Lend'); rows already on devices (or imported)
 * may hold any spelling, so reads normalise once, in the service mapper.
 * LokiJS harness as in userRow.test.ts.
 */
import type {Debt as DebtModel} from '../../../../src/data/database/models/Debt';
import {database} from '../../../../src/data/database/database';
import {createAccount, setAccountArchived} from '../../../../src/data/services/accountService';
import * as services from '../../../../src/data/services/debtService';
import * as harness from '../../../harness/services';
import {defaultAccountId} from '../../../../src/data/database/defaultAccount';
import {shiftIsoDay, todayIsoDay} from '../../../../src/domain/dates';

it('reads a legacy spelling back as one of the two debt types', async () => {
  const p1 = await harness.createDebtor('Ravi', 'u1', 'user', 'Friends', '');
  await database.write(async () => {
    await database.get<DebtModel>('debts').create(d => {
      d.description = 'old import';
      d.amount = 5;
      d.debtorId = p1;
      d.userId = 'u1';
      d.date = '2026-10-01T10:00:00';
      d.type = 'borrowing';
    });
  });
  await services.createDebt('u1', 7, 'new', p1, '2026-10-02T10:00:00', 'Lend');
  const types = (await services.getAllDebtsByUserIdAndDebtorId('u1', p1)).map(d => d.type).sort();
  expect(types).toEqual(['Borrow', 'Lend']);
});

describe('the account a debt moved money through (3.0)', () => {
  it('is the default account unless given (stored, H1), and kept when given one of the user’s accounts', async () => {
    const userId = await harness.createUser('Asha', '');
    const debtor = await harness.createDebtor('Rohit', userId, 'user', 'Person', '#555555');
    const cash = defaultAccountId(userId);
    const none = await services.createDebt(userId, 100, 'Lunch', debtor, '2026-11-05T10:00:00', 'Lend');
    expect((await services.getDebtById(none))?.accountId).toBe(cash);
    const through = await services.createDebt(userId, 100, 'Rent', debtor, '2026-11-05T10:00:00', 'Borrow', {
      accountId: cash,
    });
    expect((await services.getDebtById(through))?.accountId).toBe(cash);
  });

  it('refuses an account that is not the user’s, and stores nothing', async () => {
    const userId = await harness.createUser('Asha', '');
    const debtor = await harness.createDebtor('Rohit', userId, 'user', 'Person', '#555555');
    await expect(
      services.createDebt(userId, 100, 'Rent', debtor, '2026-11-05T10:00:00', 'Borrow', {accountId: 'nowhere'}),
    ).rejects.toBeInstanceOf(services.DebtAccountError);
    expect(await services.getAllDebtsByUserId(userId)).toEqual([]);
  });

  it('moves to an active account or to the default on edit, keeps an archived one it has, and takes no new money into one', async () => {
    const userId = await harness.createUser('Asha', '');
    const debtor = await harness.createDebtor('Rohit', userId, 'user', 'Person', '#555555');
    const bank = await createAccount(userId, {
      name: 'HDFC',
      type: 'bank',
      openingBalance: 0,
      openingDate: null,
      icon: '',
      color: '',
    });
    const id = await services.createDebt(userId, 100, 'Rent', debtor, '2026-11-05T10:00:00', 'Borrow', {
      accountId: bank,
    });
    await setAccountArchived(bank, true);
    await services.updateDebtById(id, 120, undefined, undefined, undefined, bank);
    expect((await services.getDebtById(id))?.accountId).toBe(bank);
    await services.updateDebtById(id, undefined, undefined, undefined, undefined, null);
    expect((await services.getDebtById(id))?.accountId).toBe(defaultAccountId(userId));
    await expect(services.updateDebtById(id, undefined, undefined, undefined, undefined, bank)).rejects.toBeInstanceOf(
      services.DebtAccountError,
    );
    await expect(
      services.createDebt(userId, 1, '', debtor, '2026-11-05T10:00:00', 'Lend', {accountId: bank}),
    ).rejects.toBeInstanceOf(services.DebtAccountError);
  });
});

describe('createDebt and updateDebtById refuse what the forms refuse (audit 2026-11-29, 7a)', () => {
  const setup = async () => {
    const userId = await harness.createUser('Asha', '');
    const debtor = await harness.createDebtor('Rohit', userId, 'user', 'Friends', '#555555');
    return {userId, debtor};
  };
  const tomorrow = `${shiftIsoDay(todayIsoDay(), 1)}T10:00:00`;

  it.each([
    ['zero', 0, '2026-11-05T10:00:00', 'amountNotPositive'],
    ['negative', -50, '2026-11-05T10:00:00', 'amountNotPositive'],
    ['not a number', Number.NaN, '2026-11-05T10:00:00', 'amountNotPositive'],
    ['below the smallest unit', 0.00001, '2026-11-05T10:00:00', 'amountNotPositive'],
    ['a future day', 10, tomorrow, 'dateInFuture'],
    ['a malformed date', 10, '5 Nov 2026', 'dateMalformed'],
  ])('a %s debt is refused, and nothing is stored', async (_what, amount, date, rule) => {
    const {userId, debtor} = await setup();
    await expect(services.createDebt(userId, amount, '', debtor, date, 'Lend')).rejects.toMatchObject({rule});
    expect(await services.getAllDebtsByUserId(userId)).toEqual([]);
  });

  it('a debt for a person who does not exist, or is another user’s, is refused', async () => {
    const {userId} = await setup();
    const other = await harness.createUser('Bina', '');
    const theirs = await harness.createDebtor('Rohit', other, 'user', 'Friends', '#555555');
    for (const debtor of ['nobody', theirs]) {
      await expect(services.createDebt(userId, 10, '', debtor, '2026-11-05T10:00:00', 'Lend')).rejects.toBeInstanceOf(
        services.DebtRuleError,
      );
    }
    expect(await services.getAllDebtsByUserId(userId)).toEqual([]);
  });

  it('today is allowed; an edit to zero or to a future day is refused and the row is unchanged', async () => {
    const {userId, debtor} = await setup();
    const id = await services.createDebt(userId, 100, '', debtor, `${todayIsoDay()}T00:01:00`, 'Lend');
    await expect(services.updateDebtById(id, 0)).rejects.toMatchObject({rule: 'amountNotPositive'});
    await expect(services.updateDebtById(id, 100, undefined, tomorrow)).rejects.toMatchObject({rule: 'dateInFuture'});
    expect(await services.getDebtById(id)).toMatchObject({amount: 100, date: `${todayIsoDay()}T00:01:00`});
  });
});
