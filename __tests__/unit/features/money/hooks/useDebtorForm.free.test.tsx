/**
 * Audit 2026-12-24 (B173, case PERA-104): Free shows no accounts, so a person
 * may be called what a hidden account is called ("Cash", the default account
 * every user has). With Pro the accounts are in the pickers beside people, and
 * the name stays refused. Real store, services and LokiJS database.
 */
import {act, waitFor} from '@testing-library/react-native';
import {useDebtorForm} from '../../../../../src/features/money/hooks/useDebtorForm';
import {leaveSaved} from '../../../../../src/ui/hooks/useDiscardGuard';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {resetDialogs} from '../../../../harness/mocks/dialogs';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {getAllDebtorsByUserId} from '../../../../../src/data/services/debtorService';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/ui/hooks/useDiscardGuard', () => ({
  ...jest.requireActual('../../../../../src/ui/hooks/useDiscardGuard'),
  leaveSaved: jest.fn(),
}));
afterEach(async () => {
  resetDialogs();
  await act(async () => resetEntitlement());
});

const pause = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 20))); // the accounts load

it('Free: a person may be called what a hidden account is called', async () => {
  const {userId} = await seedAccounts();
  const form = (await renderHookInApp(() => useDebtorForm())).result;
  await pause();
  await act(() => form.current.setDebtorTitle('Cash'));
  await act(() => form.current.setHeading('Friends'));
  expect(form.current.isDuplicate).toBe(false);
  expect(form.current.isValid).toBe(true);
  await act(() => form.current.save());
  expect(leaveSaved).toHaveBeenCalledTimes(1);
  expect((await getAllDebtorsByUserId(userId)).map(debtor => debtor.title)).toContain('Cash');
});

it('Pro: the name of an account stays refused', async () => {
  await seedAccounts();
  await act(async () => setEntitlement({state: 'subscribed'}));
  const form = (await renderHookInApp(() => useDebtorForm())).result;
  await act(() => form.current.setDebtorTitle('Cash'));
  await act(() => form.current.setHeading('Friends'));
  await waitFor(() => expect(form.current.isDuplicate).toBe(true));
  expect(form.current.isValid).toBe(false);
});
