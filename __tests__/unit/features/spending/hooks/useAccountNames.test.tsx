/** Account names for a row's "Category · Account" line: Pro only, so the free app's rows say the category alone. */
import {act, waitFor} from '@testing-library/react-native';
import {useAccountNames} from '../../../../../src/features/spending/hooks/useAccountNames';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderHookInApp} from '../../../../harness/render';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);

afterEach(async () => {
  await act(async () => resetEntitlement());
});

it('is empty without Pro', async () => {
  await seedAccounts();
  const {result} = await renderHookInApp(() => useAccountNames());
  expect(result.current.size).toBe(0);
});

it('names every account with Pro, the default Cash translated', async () => {
  const seed = await seedAccounts();
  await act(async () => setEntitlement({state: 'subscribed'}));
  const {result} = await renderHookInApp(() => useAccountNames());
  await waitFor(() => expect(result.current.get(seed.bank)).toBe('HDFC'));
  expect(result.current.get(seed.cash)).toBe('accounts.cash');
});
