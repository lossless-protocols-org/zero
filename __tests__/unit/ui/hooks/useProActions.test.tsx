/**
 * Restore and "manage subscription", from wherever the purchase is shown.
 * Each says how it went: a store that could not be reached is never reported
 * as "nothing found".
 */
import {act, renderHook} from '@testing-library/react-native';
import {Platform} from 'react-native';
import {useProActions} from '../../../../src/ui/hooks/useProActions';
import {createFakeBilling} from '../../../harness/fakeBilling';
import {dialogsSaid, resetDialogs} from '../../../harness/mocks/dialogs';
import {nextStoreAnswer, resetEntitlement, storeAsked} from '../../../harness/mocks/entitlement';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/pro/entitlementStore', () =>
  require('../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../src/ui/context/DialogContext', () =>
  require('../../../harness/mocks/dialogs').dialogContextMock(),
);

afterEach(() => {
  resetEntitlement();
  resetDialogs();
});

const said = dialogsSaid;

it('restore that finds Pro says so', async () => {
  nextStoreAnswer({state: 'subscribed', productId: 'zero_pro_yearly'}, {kind: 'known', records: 1});
  const {result} = await renderHook(() => useProActions(createFakeBilling()));
  await act(() => result.current.restore());
  expect(storeAsked()).toEqual(['restore']);
  expect(said()).toEqual(['success: pro.restored']);
  expect(result.current.restoring).toBe(false);
});

it('restore that finds nothing says nothing was found', async () => {
  nextStoreAnswer({}, {kind: 'known', records: 0});
  const {result} = await renderHook(() => useProActions(createFakeBilling()));
  await act(() => result.current.restore());
  expect(said()).toEqual(['info: pro.nothingToRestore']);
});

it('restore with a store that cannot say reports that, not "nothing found"', async () => {
  nextStoreAnswer({}, {kind: 'unknown', reason: 'NETWORK_ERROR'});
  const {result} = await renderHook(() => useProActions(createFakeBilling()));
  await act(() => result.current.restore());
  expect(said()).toEqual(['error: pro.storeUnreachable']);
});

// B124 (audit 2026-12-24): the GitHub build has no store; "could not be reached" read like a network fault.
it('restore on a build with no store says there is no store, not that it could not be reached', async () => {
  nextStoreAnswer({}, {kind: 'unknown', reason: 'noStore'});
  const {result} = await renderHook(() => useProActions(createFakeBilling()));
  await act(() => result.current.restore());
  expect(said()).toEqual(['info: pro.noStoreInBuild']);
});

it('restore on the App Store that synced and found no purchase says nothing was found, not "unreachable" (M5)', async () => {
  // What an App Review tester who never bought sees.
  nextStoreAnswer({}, {kind: 'unknown', reason: 'noPurchases'});
  const {result} = await renderHook(() => useProActions(createFakeBilling()));
  await act(() => result.current.restore());
  expect(said()).toEqual(['info: pro.nothingToRestore']);
});

it('restore whose App Store sync failed keeps saying the store could not be reached', async () => {
  nextStoreAnswer({}, {kind: 'unknown', reason: 'noTransactions'});
  const {result} = await renderHook(() => useProActions(createFakeBilling()));
  await act(() => result.current.restore());
  expect(said()).toEqual(['error: pro.storeUnreachable']);
});

it('restore that finds a payment still clearing, or a subscription on hold, says that', async () => {
  const {result} = await renderHook(() => useProActions(createFakeBilling()));
  nextStoreAnswer({state: 'pending', productId: 'zero_pro_yearly'}, {kind: 'known', records: 1});
  await act(() => result.current.restore());
  nextStoreAnswer({state: 'onHold', productId: 'zero_pro'}, {kind: 'known', records: 1});
  await act(() => result.current.restore());
  expect(said()).toEqual(['info: pro.pending', 'info: pro.statusOnHold']);
});

it('restore on Google Play that finds a plan on hold uses the Play words: it may be paused, not unpaid (B-06)', async () => {
  const os = jest.replaceProperty(Platform, 'OS', 'android');
  try {
    nextStoreAnswer({state: 'onHold', productId: 'zero_pro'}, {kind: 'known', records: 1});
    const {result} = await renderHook(() => useProActions(createFakeBilling()));
    await act(() => result.current.restore());
    expect(said()).toEqual(['info: pro.statusOnHoldPlay']);
  } finally {
    os.restore();
  }
});

it('a second tap while restoring asks the store once', async () => {
  const {result} = await renderHook(() => useProActions(createFakeBilling()));
  nextStoreAnswer({}, {kind: 'known', records: 0});
  await act(async () => {
    await Promise.all([result.current.restore(), result.current.restore()]);
  });
  expect(storeAsked()).toEqual(['restore']);
  expect(said()).toHaveLength(1);
});

it('opens the store page for the subscription, and says when it could not', async () => {
  const billing = createFakeBilling();
  const {result} = await renderHook(() => useProActions(billing));
  await act(() => result.current.manageSubscription());
  expect(billing.calls).toEqual(['openManageSubscriptions']);
  expect(said()).toEqual([]);

  billing.openManageSubscriptions = async () => false;
  await act(() => result.current.manageSubscription());
  expect(said()).toEqual(['error: pro.manageFailed']);
});

// G-08: from the upgrade sheet the answer cannot be a dialog over the sheet's own Modal (iOS refused to
// present it and the app froze after Close). The sheet passes its close, and it runs, and is done,
// before any word is said. From Settings nothing is passed and nothing changes.
describe('said from a sheet: the sheet goes first (G-08)', () => {
  const closesFirst = () => {
    const order: string[] = [];
    const leave = jest.fn(async () => {
      order.push(`closed after ${said().length} said`);
    });
    return {order, leave};
  };

  it.each([
    [{state: 'subscribed', productId: 'zero_pro_yearly'}, {kind: 'known', records: 1}, 'success: pro.restored'],
    [{}, {kind: 'known', records: 0}, 'info: pro.nothingToRestore'],
    [{}, {kind: 'unknown', reason: 'NETWORK_ERROR'}, 'error: pro.storeUnreachable'],
  ] as const)('restore closes the sheet, then says %#', async (entitlement, answer, words) => {
    nextStoreAnswer(entitlement, answer);
    const {order, leave} = closesFirst();
    const {result} = await renderHook(() => useProActions(createFakeBilling(), leave));
    await act(() => result.current.restore());
    expect(order).toEqual(['closed after 0 said']);
    expect(said()).toEqual([words]);
  });

  it('a store page that would not open closes the sheet, then says so; one that opened closes nothing', async () => {
    const billing = createFakeBilling();
    const {order, leave} = closesFirst();
    const {result} = await renderHook(() => useProActions(billing, leave));
    await act(() => result.current.manageSubscription());
    expect(leave).not.toHaveBeenCalled();
    billing.openManageSubscriptions = async () => false;
    await act(() => result.current.manageSubscription());
    expect(order).toEqual(['closed after 0 said']);
    expect(said()).toEqual(['error: pro.manageFailed']);
  });
});
