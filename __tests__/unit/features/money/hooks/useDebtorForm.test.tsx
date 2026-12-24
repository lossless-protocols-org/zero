/**
 * Edit person (manual-2026-12 F125, F126; B04, B20):
 * - the name is checked as it is saved, without outer spaces, so " Ra" does
 *   not pass the 3-letter minimum and is not saved as "Ra";
 * - a person cannot take an account's name, as Add person already refuses
 *   (useAccountForm): one name would stand for two things in pickers and backups.
 * Real store, services and LokiJS database.
 */
import {act, waitFor} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {fetchDebtors, selectDebtorData} from '../../../../../src/store/slices/debtorDataSlice';
import {useDebtorForm} from '../../../../../src/features/money/hooks/useDebtorForm';
import {seedAccounts} from '../../../../harness/accountsSeed';
import * as accountService from '../../../../../src/data/services/accountService';
import {createAccount} from '../../../../../src/data/services/accountService';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
// The account-name rule is a Pro rule (Free shows no accounts; useDebtorForm.free.test.tsx).
beforeEach(() => act(async () => setEntitlement({state: 'subscribed'})));
afterEach(async () => {
  jest.restoreAllMocks();
  resetDialogs();
  await act(async () => resetEntitlement());
});

const editAsha = async () => {
  const {userId} = await seedAccounts();
  await services.createDebtor('Asha', userId, null, 'Friends', null);
  await store.dispatch(fetchDebtors());
  const asha = selectDebtorData(store.getState()).find(debtor => debtor.title === 'Asha');
  expect(asha).toBeDefined();
  // Safe: asserted defined on the line above.
  const form = (await renderHookInApp(() => useDebtorForm(asha!))).result;
  return {form, id: asha!.id}; // Safe: asserted defined above.
};

it('checks the minimum length on the trimmed name', async () => {
  const {form} = await editAsha();
  await act(() => form.current.setDebtorTitle(' Ra'));
  expect(form.current.isValid).toBe(false);
  await act(() => form.current.setDebtorTitle('  Ravi  '));
  expect(form.current.isValid).toBe(true);
});

it('refuses renaming a person to the name of an account', async () => {
  const {form, id} = await editAsha();
  await act(() => form.current.setDebtorTitle('hdfc '));
  await waitFor(() => expect(form.current.isDuplicate).toBe(true));
  expect(form.current.isValid).toBe(false);
  await act(() => form.current.save());
  expect((await services.getDebtorByDebtorId(id))?.title).toBe('Asha');
});

it('keeps its own name when only the heading changes, even if an account shares it', async () => {
  const {userId} = await seedAccounts();
  await createAccount(userId, {name: 'Asha', type: 'bank', openingBalance: 0, openingDate: null, icon: '', color: ''});
  await services.createDebtor('Asha', userId, null, 'Friends', null);
  await store.dispatch(fetchDebtors());
  const asha = selectDebtorData(store.getState()).find(debtor => debtor.title === 'Asha');
  expect(asha).toBeDefined();
  // Safe: asserted defined on the line above.
  const form = (await renderHookInApp(() => useDebtorForm(asha!))).result;
  await act(() => new Promise<void>(resolve => setTimeout(resolve, 20))); // the accounts load
  await act(() => form.current.setHeading('Family'));
  expect(form.current.isDuplicate).toBe(false);
  expect(form.current.isValid).toBe(true);
});

// Phase 4 review (silent failures): when the accounts could not be read, the account-name rule was
// off and Save went through. Save now reads them again; if they still cannot be read, nothing is saved.
describe('when the account names cannot be read as the form opens', () => {
  const openFailing = async (times: 'once' | 'always') => {
    const {userId} = await seedAccounts();
    await services.createDebtor('Asha', userId, null, 'Friends', null);
    await store.dispatch(fetchDebtors());
    const asha = selectDebtorData(store.getState()).find(debtor => debtor.title === 'Asha');
    expect(asha).toBeDefined();
    const read = jest.spyOn(accountService, 'getAccounts');
    if (times === 'once') {
      read.mockRejectedValueOnce(new Error('accounts unreadable'));
    } else {
      read.mockRejectedValue(new Error('accounts unreadable'));
    }
    // Safe: asserted defined above.
    const form = (await renderHookInApp(() => useDebtorForm(asha!))).result;
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 20))); // the failed read lands
    return {form, id: asha!.id}; // Safe: asserted defined above.
  };

  it("still refuses an account's name: Save reads them again first", async () => {
    const {form, id} = await openFailing('once');
    await act(() => form.current.setDebtorTitle('HDFC'));
    await act(() => form.current.save());
    expect((await services.getDebtorByDebtorId(id))?.title).toBe('Asha');
    expect(form.current.isDuplicate).toBe(true);
  });

  it('still saves a heading change that keeps the name: the rule cannot apply to it', async () => {
    const {form, id} = await openFailing('always');
    await act(() => form.current.setHeading('Family'));
    await act(() => form.current.save());
    expect((await services.getDebtorByDebtorId(id))?.type).toBe('Family');
    expect(dialogsSaid()).toEqual([]);
  });

  it('saves nothing and says so when they still cannot be read', async () => {
    const {form, id} = await openFailing('always');
    await act(() => form.current.setDebtorTitle('Ravi'));
    await act(() => form.current.save());
    expect((await services.getDebtorByDebtorId(id))?.title).toBe('Asha');
    expect(dialogsSaid()).toEqual(['error: debtor.saveFailed']);
  });
});
