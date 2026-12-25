/**
 * A-10 on screen: the service refuses a person whose name another person
 * already has (DebtorNameTakenError), which the edit form can miss when its
 * own list is behind (a person added elsewhere since it opened). The name field
 * then says the name is taken, as it does for a name it can see; no dialog,
 * and the form stays open. Real store, services and LokiJS database.
 */
import {act} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {fetchDebtors, selectDebtorData} from '../../../../../src/store/slices/debtorDataSlice';
import {useDebtorForm} from '../../../../../src/features/money/hooks/useDebtorForm';
import {leaveSaved} from '../../../../../src/ui/hooks/useDiscardGuard';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import * as services from '../../../../harness/services';
import {renderHookInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/ui/hooks/useDiscardGuard', () => ({
  ...jest.requireActual('../../../../../src/ui/hooks/useDiscardGuard'),
  leaveSaved: jest.fn(),
}));
afterEach(() => resetDialogs());

it('A-10 a rename the service refuses as taken is said on the name field, and the form stays open', async () => {
  const {userId} = await seedAccounts();
  const ashaId = await services.createDebtor('Asha', userId, null, 'Friends', null);
  await store.dispatch(fetchDebtors());
  const asha = selectDebtorData(store.getState()).find(debtor => debtor.id === ashaId);
  expect(asha).toBeDefined();
  // Safe: asserted defined on the line above.
  const form = (await renderHookInApp(() => useDebtorForm(asha!))).result;
  // Added elsewhere after the form read its list.
  await services.createDebtor('Ravi', userId, null, 'Friends', null);
  await act(() => form.current.setDebtorTitle('ravi '));
  expect(form.current.isDuplicate).toBe(false);
  expect(form.current.isValid).toBe(true);

  await act(() => form.current.save());

  expect(form.current.isDuplicate).toBe(true);
  expect(form.current.isValid).toBe(false);
  expect(dialogsSaid()).toEqual([]);
  expect(leaveSaved).not.toHaveBeenCalled();
  expect((await services.getDebtorByDebtorId(ashaId))?.title).toBe('Asha');
  // Another name is free.
  await act(() => form.current.setDebtorTitle('Ravi K'));
  expect(form.current.isDuplicate).toBe(false);
});
