/**
 * The account form's starting count (audit 2026-11-29 H2): what the form
 * shows is what it saves. Switching "Has a balance already" on in an edit
 * saves the "as of" day the form shows, even when the owner leaves it; a
 * balance that loaded "from the start" keeps no day until the owner picks one.
 */
import {act, waitFor} from '@testing-library/react-native';
import * as accountService from '../../../../../src/data/services/accountService';
import {AccountRuleError, getAccountById, getAccounts} from '../../../../../src/data/services/accountService';
import {getAllDebtsByUserId} from '../../../../../src/data/services/debtService';
import {getAllDebtorsByUserId} from '../../../../../src/data/services/debtorService';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {getAccountBalance, getNetWorth} from '../../../../../src/data/services/netWorthService';
import {useAccountForm} from '../../../../../src/features/accounts/hooks/useAccountForm';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderHookInApp} from '../../../../harness/render';
import * as services from '../../../../harness/services';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import en from '../../../../../src/i18n/locales/en.json';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

it('edit, switch the balance on, leave the day: the day shown is saved and the balance reads as typed', async () => {
  const seed = await seedAccounts(); // Cash 0 from the start (default)
  await services.createExpense(seed.userId, 'Old spending', 2000, '', seed.snacks, '2026-10-05T10:00:00', {
    accountId: seed.cash,
  });
  const {result} = await renderHookInApp(() => useAccountForm(seed.cash));
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.hasBalance).toBe(false);
  await act(async () => result.current.setHasBalance(true));
  await act(async () => result.current.setBalance('5000'));
  const shown = result.current.asOf;
  await act(async () => result.current.save());
  expect(await getAccountById(seed.cash)).toMatchObject({openingBalance: 5000, openingDate: shown});
  // 5,000 counted at the end of the day shown; the 2,000 spent before it is already in that count.
  expect((await getAccountBalance(seed.userId, seed.cash, todayIsoDay())).balance).toBe(5000);
});

it('a balance from the start, edited elsewhere, keeps no day', async () => {
  const seed = await seedAccounts(); // HDFC 5,000 from the start
  const {result} = await renderHookInApp(() => useAccountForm(seed.bank));
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.hasBalance).toBe(true);
  await act(async () => result.current.setName('HDFC savings'));
  await act(async () => result.current.save());
  expect(await getAccountById(seed.bank)).toMatchObject({
    name: 'HDFC savings',
    openingBalance: 5000,
    openingDate: null,
  });
});

describe('the default account stays held and paid with (A1: notADefaultType)', () => {
  beforeEach(() => {
    resetDialogs();
    setMockTranslations({'accounts.notADefaultType': en.accounts.notADefaultType});
  });
  afterEach(() => {
    setMockTranslations({});
    jest.restoreAllMocks();
  });

  it('the form cannot make the default owed or not paid with', async () => {
    const seed = await seedAccounts();
    const {result} = await renderHookInApp(() => useAccountForm(seed.cash));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.sideLocked).toBe(true);
    expect(result.current.paysLocked).toBe(true);
    await act(async () => result.current.setSide('owed'));
    await act(async () => result.current.setPaysWith(false));
    expect(result.current.side).toBe('held');
    expect(result.current.paysWith).toBe(true);
    await act(async () => result.current.save());
    expect(await getAccountById(seed.cash)).toMatchObject({type: 'cash', isDefault: true});
    expect(dialogsSaid()).toEqual([]);
  });

  it('if the service refuses anyway, the owner is told why in plain words', async () => {
    const seed = await seedAccounts();
    jest.spyOn(accountService, 'updateAccount').mockRejectedValue(new AccountRuleError('notADefaultType'));
    const {result} = await renderHookInApp(() => useAccountForm(seed.cash));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => result.current.setName('Wallet'));
    await act(async () => result.current.save());
    expect(dialogsSaid()).toEqual([`error: ${en.accounts.notADefaultType}`]);
  });
});

describe('"A person" on the owed add form (owner decision 1: a person is a debtor, not a loan)', () => {
  beforeEach(() => {
    resetDialogs();
    jest.mocked(goBack).mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  const addPerson = async (fill: (form: ReturnType<typeof useAccountForm>) => void) => {
    const view = await renderHookInApp(() => useAccountForm(undefined, 'owed'));
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    expect(view.result.current.personOffered).toBe(true);
    await act(async () => view.result.current.setPerson(true));
    await act(async () => fill(view.result.current));
    return view;
  };

  it('Ravi under Friends: one debtor, no debt row, no account; net worth unchanged', async () => {
    const seed = await seedAccounts(); // Cash 0 (default), HDFC 5,000, Amex −1,500, Index fund 9,000
    // 0 + 5,000 − 1,500 + 9,000 = 12,500
    expect((await getNetWorth(seed.userId, todayIsoDay())).total).toBe(12_500);
    const accountsBefore = (await getAccounts(seed.userId)).length;
    const {result} = await addPerson(form => {
      form.setName('Ravi');
      form.setHeading('Friends');
    });
    expect(result.current.isValid).toBe(true);
    await act(async () => result.current.save());
    expect(goBack).toHaveBeenCalledTimes(1);
    expect((await getAllDebtorsByUserId(seed.userId)).map(p => [p.title, p.type])).toEqual([['Ravi', 'Friends']]);
    expect(await getAllDebtsByUserId(seed.userId)).toEqual([]);
    expect((await getAccounts(seed.userId)).length).toBe(accountsBefore);
    expect((await getNetWorth(seed.userId, todayIsoDay())).total).toBe(12_500);
  });

  it('a person is only a name and a heading (owner, 2026-11-29): turning "A person" on drops a balance already typed', async () => {
    const seed = await seedAccounts();
    const view = await renderHookInApp(() => useAccountForm(undefined, 'owed'));
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    await act(async () => {
      view.result.current.setName('Ravi');
      view.result.current.setHasBalance(true);
      view.result.current.setOwedWay('owedToMe');
      view.result.current.setBalance('5000');
    });
    await act(async () => view.result.current.setPerson(true));
    await act(async () => view.result.current.setHeading('Friends'));
    expect(view.result.current.hasBalance).toBe(false);
    await act(async () => view.result.current.save());
    expect((await getAllDebtorsByUserId(seed.userId)).map(p => p.title)).toEqual(['Ravi']);
    expect(await getAllDebtsByUserId(seed.userId)).toEqual([]);
  });

  it('refuses a person whose name is already a person’s, in any case', async () => {
    const seed = await seedAccounts();
    await services.createDebtor('Ravi', seed.userId, 'user', 'Friends', '');
    const {result} = await addPerson(form => {
      form.setName(' ravi ');
      form.setHeading('Friends');
    });
    await waitFor(() => expect(result.current.isDuplicate).toBe(true));
    expect(result.current.isValid).toBe(false);
    await act(async () => result.current.save());
    expect((await getAllDebtorsByUserId(seed.userId)).length).toBe(1);
  });

  it('one person is never both: a person named as an account, or an owed account named as a person, is refused', async () => {
    const seed = await seedAccounts();
    await services.createDebtor('Ravi', seed.userId, 'user', 'Friends', '');
    const asPerson = await addPerson(form => {
      form.setName('hdfc');
      form.setHeading('Friends');
    });
    await waitFor(() => expect(asPerson.result.current.isDuplicate).toBe(true));
    expect(asPerson.result.current.isValid).toBe(false);
    await act(async () => asPerson.result.current.setPerson(false));
    await act(async () => {
      asPerson.result.current.setName('Ravi');
      asPerson.result.current.setHeading('Loans');
    });
    expect(asPerson.result.current.isDuplicate).toBe(true);
    expect(asPerson.result.current.isValid).toBe(false);
    await act(async () => asPerson.result.current.save());
    expect((await getAccounts(seed.userId)).some(account => account.name === 'Ravi')).toBe(false);
  });

  it('M7: two taps on Add in one frame add Ravi once', async () => {
    const seed = await seedAccounts();
    const {result} = await addPerson(form => {
      form.setName('Ravi');
      form.setHeading('Friends');
    });
    await act(async () => {
      await Promise.all([result.current.save(), result.current.save()]);
    });
    expect((await getAllDebtorsByUserId(seed.userId)).length).toBe(1);
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('M7: two taps on Add for an account add it once', async () => {
    const seed = await seedAccounts();
    const view = await renderHookInApp(() => useAccountForm(undefined, 'held'));
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    await act(async () => view.result.current.setName('Wallet'));
    const before = (await getAccounts(seed.userId)).length;
    await act(async () => {
      await Promise.all([view.result.current.save(), view.result.current.save()]);
    });
    expect((await getAccounts(seed.userId)).length).toBe(before + 1);
  });

  it('an edit never offers "A person"', async () => {
    const seed = await seedAccounts();
    const {result} = await renderHookInApp(() => useAccountForm(seed.card));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.personOffered).toBe(false);
  });
});

describe('"From the start" (left over from B, H2)', () => {
  it('an account that loads with an amount and no day says so instead of a day', async () => {
    const seed = await seedAccounts(); // HDFC 5,000 from the start
    const {result} = await renderHookInApp(() => useAccountForm(seed.bank));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.fromStart).toBe(true);
    await act(async () => result.current.setAsOf(shiftIsoDay(todayIsoDay(), -1)));
    expect(result.current.fromStart).toBe(false);
  });

  it('a new balance is never from the start', async () => {
    await seedAccounts();
    const {result} = await renderHookInApp(() => useAccountForm(undefined, 'held'));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => result.current.setHasBalance(true));
    expect(result.current.fromStart).toBe(false);
  });
});
