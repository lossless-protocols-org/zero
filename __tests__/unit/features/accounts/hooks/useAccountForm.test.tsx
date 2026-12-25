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
import * as recurringService from '../../../../../src/data/services/recurringService';
import {getRules} from '../../../../../src/data/services/recurringService';
import {getAllDebtorsByUserId} from '../../../../../src/data/services/debtorService';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {getAccountBalance, getNetWorth} from '../../../../../src/data/services/netWorthService';
import {useAccountForm} from '../../../../../src/features/accounts/hooks/useAccountForm';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderHookInApp} from '../../../../harness/render';
import * as services from '../../../../harness/services';
import {answerNextDialog, dialogsSaid, dialogsShown, resetDialogs} from '../../../../harness/mocks/dialogs';
import * as producers from '../../../../../src/pro/producers';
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
  await act(async () => result.current.setName('Harbor savings'));
  await act(async () => result.current.save());
  expect(await getAccountById(seed.bank)).toMatchObject({
    name: 'Harbor savings',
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

describe('A11: a preset heading sets the marks it means (new account)', () => {
  const addOn = async (side: 'held' | 'owed', heading: string, name: string) => {
    const seed = await seedAccounts();
    const view = await renderHookInApp(() => useAccountForm(undefined, side));
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    await act(async () => view.result.current.setName(name));
    await act(async () => view.result.current.setHeading(heading));
    return {seed, view};
  };
  const savedType = async (userId: string, name: string) =>
    (await getAccounts(userId)).find(account => account.name === name)?.type;

  it('Loans, saved with the defaults, is stored as a loan, not a card', async () => {
    const {seed, view} = await addOn('owed', 'accounts.headLoans', 'Car loan');
    expect(view.result.current.paysWith).toBe(false);
    await act(async () => view.result.current.save());
    expect(await savedType(seed.userId, 'Car loan')).toBe('loan');
  });

  it('Cards is paid with, so it is stored as a card', async () => {
    const {seed, view} = await addOn('owed', 'accounts.headLoans', 'Visa');
    await act(async () => view.result.current.setHeading('accounts.headCards'));
    expect(view.result.current.paysWith).toBe(true);
    await act(async () => view.result.current.save());
    expect(await savedType(seed.userId, 'Visa')).toBe('card');
  });

  it('Funds is priced, so it is stored as an investment', async () => {
    const {seed, view} = await addOn('held', 'accounts.kindFunds', 'Index fund 2');
    expect(view.result.current.priced).toBe(true);
    expect(view.result.current.paysWith).toBe(false);
    await act(async () => view.result.current.save());
    expect(await savedType(seed.userId, 'Index fund 2')).toBe('investment');
  });

  it('the switches can still be flipped after, and an own word sets nothing', async () => {
    const {view} = await addOn('owed', 'accounts.headLoans', 'Odd one');
    await act(async () => view.result.current.setPaysWith(true));
    expect(view.result.current.paysWith).toBe(true);
    await act(async () => view.result.current.setHeading('Family IOUs'));
    expect(view.result.current.paysWith).toBe(true);
  });

  it('opening an old loan stored as a card keeps it a card (a load is not a pick)', async () => {
    const seed = await seedAccounts(); // Amex: a card
    const {result} = await renderHookInApp(() => useAccountForm(seed.card));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.paysWith).toBe(true);
  });
});

describe('A12, ruling D-O W3: a repayment on a new loan or card makes its repeating move', () => {
  beforeEach(() => {
    resetDialogs();
    jest.mocked(goBack).mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  const newOwed = async (heading: string, name: string) => {
    const seed = await seedAccounts();
    const view = await renderHookInApp(() => useAccountForm(undefined, 'owed'));
    await waitFor(() => expect(view.result.current.ready).toBe(true));
    await act(async () => view.result.current.setName(name));
    await act(async () => view.result.current.setHeading(heading));
    return {seed, view};
  };

  it('a loan with 12,000 every month: one transfer rule from the default account to the new loan', async () => {
    const {seed, view} = await newOwed('accounts.headLoans', 'Car loan');
    expect(view.result.current.repayOffered).toBe(true);
    await act(async () => view.result.current.setRepayAmount('12000'));
    await act(async () => view.result.current.setRepayEvery('month'));
    const next = view.result.current.repayNext;
    expect(next).toBe(shiftIsoDay(todayIsoDay(), 30));
    await act(async () => view.result.current.save());
    const loan = (await getAccounts(seed.userId)).find(account => account.name === 'Car loan');
    const rules = await getRules(seed.userId);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({
      target: 'transfer',
      accountId: seed.cash,
      toAccountId: loan?.id,
      amount: 12000,
      cadence: 'monthly',
      interval: 1,
      startDate: next,
      title: 'accounts.repayTitle',
    });
    expect(goBack).toHaveBeenCalled();
  });

  it('a card with a repayment every 2 weeks: weekly, every second week', async () => {
    const {seed, view} = await newOwed('accounts.headCards', 'Visa');
    await act(async () => view.result.current.setRepayAmount('500'));
    await act(async () => view.result.current.setRepayEvery('twoWeeks'));
    await act(async () => view.result.current.save());
    const rules = await getRules(seed.userId);
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({cadence: 'weekly', interval: 2, amount: 500});
  });

  it('no amount, no rule; and none is offered on Held or for a person', async () => {
    const {seed, view} = await newOwed('accounts.headLoans', 'Car loan');
    await act(async () => view.result.current.save());
    expect(await getRules(seed.userId)).toHaveLength(0);
    const held = await renderHookInApp(() => useAccountForm(undefined, 'held'));
    await waitFor(() => expect(held.result.current.ready).toBe(true));
    expect(held.result.current.repayOffered).toBe(false);
    await act(async () => view.result.current.setPerson(true));
    expect(view.result.current.repayOffered).toBe(false);
  });

  it('if the rule cannot be written, the loan stays and the owner is told; the form still closes', async () => {
    const {seed, view} = await newOwed('accounts.headLoans', 'Car loan');
    jest.spyOn(recurringService, 'createRule').mockRejectedValueOnce(new Error('disk full'));
    await act(async () => view.result.current.setRepayAmount('12000'));
    await act(async () => view.result.current.save());
    expect((await getAccounts(seed.userId)).some(account => account.name === 'Car loan')).toBe(true);
    expect(dialogsSaid().some(said => said.includes('accounts.repayNotSet'))).toBe(true);
    expect(goBack).toHaveBeenCalled();
  });
});

/** Owner A3 (manual-2026-12 F163 part 2): the day defaults to today, and the field says so. */
describe('the opening balance says which day it is for', () => {
  it('reads "Balance today" while the day is today, and "Balance" once another day or the start is shown', async () => {
    const seed = await seedAccounts(); // HDFC 5,000 from the start
    const {result} = await renderHookInApp(() => useAccountForm(undefined, 'held'));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => result.current.setHasBalance(true));
    expect(result.current.balanceLabel).toBe('accounts.balanceTodayLabel');
    await act(async () => result.current.setAsOf(shiftIsoDay(todayIsoDay(), -1)));
    expect(result.current.balanceLabel).toBe('accounts.balance');

    const edit = await renderHookInApp(() => useAccountForm(seed.bank));
    await waitFor(() => expect(edit.result.current.fromStart).toBe(true));
    expect(edit.result.current.balanceLabel).toBe('accounts.balance');
  });
});

describe('audit 2026-12-24', () => {
  beforeEach(() => {
    resetDialogs();
    jest.mocked(goBack).mockClear();
  });
  afterEach(() => {
    setMockTranslations({});
    jest.restoreAllMocks();
  });

  // B143: a bill paid from a closed account "Needs an account"; its reminder must not still come.
  it('B143: closing an account, and reopening it, sets the reminders again', async () => {
    const seed = await seedAccounts();
    const rerun = jest.spyOn(producers, 'rerunProducers').mockResolvedValue();
    const {result} = await renderHookInApp(() => useAccountForm(seed.bank));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => result.current.toggleClosed());
    expect((await getAccountById(seed.bank))?.active).toBe(false);
    expect(rerun).toHaveBeenCalledTimes(1);
    await act(async () => result.current.toggleClosed());
    expect((await getAccountById(seed.bank))?.active).toBe(true);
    expect(rerun).toHaveBeenCalledTimes(2);
  });

  it('B143: a reminder that cannot be set does not say the close failed', async () => {
    const seed = await seedAccounts();
    jest.spyOn(producers, 'rerunProducers').mockRejectedValue(new Error('no scheduler'));
    const {result} = await renderHookInApp(() => useAccountForm(seed.bank));
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => result.current.toggleClosed());
    expect((await getAccountById(seed.bank))?.active).toBe(false);
    expect(result.current.loaded?.active).toBe(false);
    expect(dialogsSaid().filter(line => line.startsWith('error'))).toEqual([]);
  });

  // B155: a closed account holding nothing is on no list, so its name was taken for good.
  describe('B155: adding an account under the name of a closed one', () => {
    const addHdfcAgain = async () => {
      const seed = await seedAccounts();
      await accountService.setAccountArchived(seed.bank, true);
      jest.spyOn(producers, 'rerunProducers').mockResolvedValue();
      const view = await renderHookInApp(() => useAccountForm());
      await waitFor(() => expect(view.result.current.ready).toBe(true));
      await act(async () => view.result.current.setName('hdfc'));
      await act(async () => view.result.current.setHeading('accounts.typeBank'));
      return {seed, view};
    };

    it('offers to reopen it, and does on OK: no second account', async () => {
      const {seed, view} = await addHdfcAgain();
      await act(async () => view.result.current.save());
      expect(dialogsShown()).toEqual([
        expect.objectContaining({message: 'accounts.nameTakenClosed', okLabel: 'accounts.reopenAccount'}),
      ]);
      expect((await getAccountById(seed.bank))?.active).toBe(true);
      expect((await getAccounts(seed.userId)).filter(a => a.name.toLowerCase() === 'hdfc')).toHaveLength(1);
      expect(goBack).toHaveBeenCalledTimes(1);
    });

    it('on Cancel nothing changes and the form stays, ready for another name', async () => {
      const {seed, view} = await addHdfcAgain();
      answerNextDialog(false);
      await act(async () => view.result.current.save());
      expect((await getAccountById(seed.bank))?.active).toBe(false);
      expect(goBack).not.toHaveBeenCalled();
      await act(async () => view.result.current.setName('HDFC two'));
      await act(async () => view.result.current.save());
      expect((await getAccounts(seed.userId)).map(a => a.name)).toContain('HDFC two');
    });

    it('an open account of that name is still refused as before', async () => {
      await seedAccounts();
      const view = await renderHookInApp(() => useAccountForm());
      await waitFor(() => expect(view.result.current.ready).toBe(true));
      await act(async () => view.result.current.setName('hdfc'));
      await act(async () => view.result.current.setHeading('accounts.typeBank'));
      await act(async () => view.result.current.save());
      expect(dialogsSaid()).toEqual(['error: accounts.nameTaken']);
    });
  });

  // B157: the switch locks once the account is the default, so a change left on it could not be undone.
  describe('B157: Make default is offered only while the form shows an account a default may be', () => {
    it('with "I pay with this" turned off it is not offered; back on, it is, and Update saves', async () => {
      const seed = await seedAccounts();
      const {result} = await renderHookInApp(() => useAccountForm(seed.bank));
      await waitFor(() => expect(result.current.ready).toBe(true));
      expect(result.current.canMakeDefault).toBe(true);
      await act(async () => result.current.setPaysWith(false));
      expect(result.current.canMakeDefault).toBe(false);
      await act(async () => result.current.makeDefault());
      expect((await getAccountById(seed.bank))?.isDefault).toBe(false);
      await act(async () => result.current.setPaysWith(true));
      expect(result.current.canMakeDefault).toBe(true);
      await act(async () => result.current.makeDefault());
      await act(async () => result.current.save());
      expect(dialogsSaid().filter(line => line.startsWith('error'))).toEqual([]);
      expect(await getAccountById(seed.bank)).toMatchObject({isDefault: true, type: 'bank'});
    });

    it('switched to Owed it is not offered', async () => {
      const seed = await seedAccounts();
      const {result} = await renderHookInApp(() => useAccountForm(seed.bank));
      await waitFor(() => expect(result.current.ready).toBe(true));
      await act(async () => result.current.setSide('owed'));
      expect(result.current.canMakeDefault).toBe(false);
    });
  });

  // B158: the price switch turns "I pay with this" off; leaving Held takes the price away and must give it back.
  it('B158: price on, Owed, then Held: both switches as on an untouched form, and it is saved as paid with', async () => {
    const seed = await seedAccounts();
    const {result} = await renderHookInApp(() => useAccountForm());
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => result.current.setName('Test N'));
    await act(async () => result.current.setPriced(true));
    expect([result.current.priced, result.current.paysWith]).toEqual([true, false]);
    await act(async () => result.current.setSide('owed'));
    await act(async () => result.current.setSide('held'));
    expect([result.current.priced, result.current.paysWith]).toEqual([false, true]);
    await act(async () => result.current.setHeading('accounts.typeBank'));
    await act(async () => result.current.save());
    expect((await getAccounts(seed.userId)).find(a => a.name === 'Test N')?.type).toBe('bank');
  });

  // B162: as the move and money-in forms refuse them, with the reason under the field.
  describe('B162: amounts the currency cannot hold', () => {
    const newHeld = async () => {
      await seedAccounts();
      const view = await renderHookInApp(() => useAccountForm());
      await waitFor(() => expect(view.result.current.ready).toBe(true));
      await act(async () => view.result.current.setName('Test I'));
      await act(async () => view.result.current.setHeading('accounts.typeBank'));
      await act(async () => view.result.current.setHasBalance(true));
      return view;
    };

    it.each([
      ['1.005', /at most 2 decimal places/],
      ['100000000001', /cannot exceed/],
      ['99999999999999', /cannot exceed/],
      ['-100000000001', /cannot exceed/],
    ])('a balance of %s turns Add off and says why', async (typed, reason) => {
      const {result} = await newHeld();
      await act(async () => result.current.setBalance(typed));
      expect(result.current.balanceError).toMatch(reason);
      expect(result.current.isValid).toBe(false);
    });

    it('a balance of nothing, or below zero, is still fine; and one not asked for is not checked', async () => {
      const {result} = await newHeld();
      for (const typed of ['', '0', '-250.5', '100000000000']) {
        await act(async () => result.current.setBalance(typed));
        expect(result.current.balanceError).toBeUndefined();
        expect(result.current.isValid).toBe(true);
      }
      await act(async () => result.current.setBalance('1.005'));
      await act(async () => result.current.setHasBalance(false));
      expect(result.current.balanceError).toBeUndefined();
      expect(result.current.isValid).toBe(true);
    });

    it.each([
      ['1.005', /at most 2 decimal places/],
      ['100000000001', /cannot exceed/],
    ])('a repayment of %s turns Add off and says why', async (typed, reason) => {
      await seedAccounts();
      const {result} = await renderHookInApp(() => useAccountForm(undefined, 'owed'));
      await waitFor(() => expect(result.current.ready).toBe(true));
      await act(async () => result.current.setName('Car loan'));
      await act(async () => result.current.setHeading('accounts.headLoans'));
      expect(result.current.isValid).toBe(true);
      await act(async () => result.current.setRepayAmount(typed));
      expect(result.current.repayError).toMatch(reason);
      expect(result.current.isValid).toBe(false);
    });
  });
});
