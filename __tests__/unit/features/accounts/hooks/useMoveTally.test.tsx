/**
 * "Make it an account" (Pro, model A2) is for a 2.8 tally only. Audit 2026-12-24 (B114, case
 * PERA-110): since 3.0 a person's heading is the owner's own word, and "Other", "Loan", "Emi" or
 * "Credit Card" may be one. What keeps the two apart is on the row already: 2.8 stored the
 * kind's own icon with a tally, 3.0 stores the person icon with every person.
 */
import {act} from '@testing-library/react-native';
import {useMoveTally} from '../../../../../src/features/accounts/hooks/useMoveTally';
import {PERSON_ICON, DEFAULT_PERSON_COLOR} from '../../../../../src/domain/people';
import {store} from '../../../../../src/store/store';
import {fetchDebtors} from '../../../../../src/store/slices/debtorDataSlice';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderHookInApp} from '../../../../harness/render';
import * as services from '../../../../harness/services';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts();
  await act(async () => setEntitlement({state: 'subscribed'}));
});
afterEach(() => act(async () => resetEntitlement()));

const offeredFor = async (debtorId: string): Promise<boolean> => {
  await act(async () => {
    await store.dispatch(fetchDebtors());
  });
  return (await renderHookInApp(() => useMoveTally(debtorId))).result.current.offered;
};

it.each(['Other', 'Loan', 'Emi', 'Credit Card'])(
  'a person listed under an own heading spelled "%s" is a person: nothing is offered',
  async heading => {
    const noor = await services.createDebtor('Noor', seed.userId, PERSON_ICON, heading, DEFAULT_PERSON_COLOR);
    expect(await offeredFor(noor)).toBe(false);
  },
);

it('a 2.8 tally, stored with its kind’s own icon, is still offered the move', async () => {
  const loan = await services.createDebtor('Car loan', seed.userId, 'landmark', 'Loan', '#3D9960');
  expect(await offeredFor(loan)).toBe(true);
});

it('a tally with no icon stored (an old backup) is still offered the move', async () => {
  const other = await services.createDebtor('Shop tab', seed.userId, null, 'Other', null);
  expect(await offeredFor(other)).toBe(true);
});
