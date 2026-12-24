/**
 * Audit 2026-12-24, B109 and B166: From and To offer the open accounts and
 * people, and an edit also keeps its own ends, closed or not, so a typo in
 * an old move can be fixed without choosing another account and the delete
 * strip still names both ends. Real LokiJS database.
 */
import React from 'react';
import {Pressable, Text} from 'react-native';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {database} from '../../../../../src/data/database/database';
import type {Debtor} from '../../../../../src/data/database/models/Debtor';
import {setAccountArchived} from '../../../../../src/data/services/accountService';
import {createDebt, getDebtById} from '../../../../../src/data/services/debtService';
import {getAccountBalance, getPersonBalances} from '../../../../../src/data/services/netWorthService';
import {createTransfer, getTransferById} from '../../../../../src/data/services/transferService';
import {useTransferForm} from '../../../../../src/features/accounts/hooks/useTransferForm';
import {todayIsoDay} from '../../../../../src/domain/dates';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {renderHookInApp, renderInApp} from '../../../../harness/render';
import * as services from '../../../../harness/services';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts(); // Cash 0 (default), HDFC 5,000, Amex −1,500, Index fund 9,000
});
afterEach(() => {
  setMockTranslations({});
  jest.restoreAllMocks();
});

/** The ids the From picker offers, read from the sheet it opens. */
const offeredBy = (form: ReturnType<typeof useTransferForm>): string[] => {
  const show = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
  form.pickFrom();
  // The picker's payload, as useTransferForm builds it: its accounts are the ends offered.
  const payload = (show.mock.calls[0]?.[1] as {payload: {accounts: Array<{id: string}>}}).payload;
  show.mockRestore();
  return payload.accounts.map(end => end.id);
};

/** HDFC to Index fund, then Index fund is closed. */
const moveThroughClosed = async () => {
  const id = await createTransfer(seed.userId, {
    fromAccountId: seed.bank,
    toAccountId: seed.fund,
    amount: 400,
    date: '2026-11-12',
    note: '',
  });
  await setAccountArchived(seed.fund, true);
  return id;
};

describe('B109: a move or a debt whose account was closed', () => {
  it('opens with both ends, and its note is saved without choosing another account', async () => {
    const id = await moveThroughClosed();
    const before = (await getAccountBalance(seed.userId, seed.fund, todayIsoDay())).balance;
    const {result} = await renderHookInApp(() => useTransferForm(id, {}));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect([result.current.from?.name, result.current.to?.name]).toEqual(['HDFC', 'Index fund']);
    expect(result.current.missingEnd).toBeNull();
    await act(async () => result.current.setNote('Savings'));
    expect(result.current.isValid).toBe(true);
    await act(async () => result.current.save());
    expect(await getTransferById(id)).toMatchObject({
      fromAccountId: seed.bank,
      toAccountId: seed.fund,
      amount: 400,
      note: 'Savings',
    });
    expect((await getAccountBalance(seed.userId, seed.fund, todayIsoDay())).balance).toBe(before);
  });

  it('the delete strip names the closed end too', async () => {
    setMockTranslations({
      'transaction.deleted': "Deleted '{{title}}' {{amount}}",
      'transaction.moveName': '{{from}} → {{to}}',
    });
    const id = await moveThroughClosed();
    const EditMove = () => {
      const form = useTransferForm(id, {});
      return form.loaded ? (
        <Pressable accessibilityRole="button" onPress={() => form.remove().catch(() => undefined)}>
          <Text>delete</Text>
        </Pressable>
      ) : null;
    };
    await renderInApp(<EditMove />);
    await waitFor(() => expect(screen.getByText('delete')).toBeTruthy());
    await fireEvent.press(screen.getByText('delete'));
    expect(await screen.findByText("Deleted 'HDFC → Index fund' ₹400")).toBeTruthy();
  });

  it('a new move still offers only open accounts; the edit offers its own closed end and no other', async () => {
    const id = await moveThroughClosed();
    await setAccountArchived(seed.card, true);
    const fresh = await renderHookInApp(() => useTransferForm(undefined, {}));
    await waitFor(() => expect(fresh.result.current.loaded).toBe(true));
    expect(offeredBy(fresh.result.current).sort()).toEqual([`a:${seed.bank}`, `a:${seed.cash}`].sort());
    const edit = await renderHookInApp(() => useTransferForm(id, {}));
    await waitFor(() => expect(edit.result.current.loaded).toBe(true));
    expect(offeredBy(edit.result.current).sort()).toEqual(
      [`a:${seed.bank}`, `a:${seed.cash}`, `a:${seed.fund}`].sort(),
    );
  });

  it('a lend through an account since closed opens with that account, and its amount can be fixed', async () => {
    const ravi = await services.createDebtor('Ravi', seed.userId, null, 'Friends', null);
    const debtId = await createDebt(seed.userId, 700, '', ravi, '2026-11-12T10:00:00', 'Lend', {accountId: seed.bank});
    await setAccountArchived(seed.bank, true);
    const {result} = await renderHookInApp(() => useTransferForm(undefined, {debtId}));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect([result.current.from?.name, result.current.to?.name]).toEqual(['HDFC', 'Ravi']);
    await act(async () => result.current.setAmount('750'));
    expect(result.current.isValid).toBe(true);
    await act(async () => result.current.save());
    expect(await getDebtById(debtId)).toMatchObject({amount: 750, accountId: seed.bank});
  });
});

describe('B166: a person switched off (only an old backup can)', () => {
  const switchedOff = async () => {
    const ravi = await services.createDebtor('Ravi', seed.userId, null, 'Friends', null);
    const debtId = await createDebt(seed.userId, 700, '', ravi, '2026-11-12T10:00:00', 'Lend', {accountId: seed.bank});
    await database.write(async () => {
      const row = await database.get<Debtor>('debtors').find(ravi);
      await row.update(d => {
        d.debtorStatus = false;
      });
    });
    return {ravi, debtId};
  };

  it('is told apart by getPersonBalances', async () => {
    const {ravi} = await switchedOff();
    const asha = await services.createDebtor('Asha', seed.userId, null, 'Friends', null);
    const people = await getPersonBalances(seed.userId, todayIsoDay());
    expect(people.map(p => [p.debtorId, p.active]).sort()).toEqual(
      [
        [ravi, false],
        [asha, true],
      ].sort(),
    );
  });

  it('is not offered for a new move, as Debts does not list them', async () => {
    const {ravi} = await switchedOff();
    const {result} = await renderHookInApp(() => useTransferForm(undefined, {}));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(offeredBy(result.current)).not.toContain(`p:${ravi}`);
  });

  it('stays the end of their own lend when it is opened to edit', async () => {
    const {debtId} = await switchedOff();
    const {result} = await renderHookInApp(() => useTransferForm(undefined, {debtId}));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect([result.current.from?.name, result.current.to?.name]).toEqual(['HDFC', 'Ravi']);
  });
});
