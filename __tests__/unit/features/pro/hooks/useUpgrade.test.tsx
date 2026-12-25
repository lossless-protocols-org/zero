/**
 * The upgrade sheet's dealings with the store (3.0): what is on offer, and
 * how each way a purchase can end is said. Pro is announced only when the
 * entitlement says so.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import {useUpgrade} from '../../../../../src/features/pro/hooks/useUpgrade';
import type {StoreProduct} from '../../../../../src/pro/schema';
import {dialogsSaid, holdAlerts, resetDialogs} from '../../../../harness/mocks/dialogs';
import {nextStoreAnswer, resetEntitlement, storeAsked} from '../../../../harness/mocks/entitlement';
import {createFakeBilling, type FakeBilling} from '../../../../harness/fakeBilling';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);

const MONTHLY: StoreProduct = {
  id: 'zero_pro',
  displayPrice: '₹99.00',
  currencyCode: 'INR',
  priceMicros: 99_000_000,
  period: 'month',
  trialDays: 14,
  offerToken: 'trial-token',
};
const YEARLY: StoreProduct = {
  id: 'zero_pro_yearly',
  displayPrice: '₹899.00',
  currencyCode: 'INR',
  priceMicros: 899_000_000,
  period: 'year',
  trialDays: 14,
  offerToken: 'yearly-trial-token',
};

let billing: FakeBilling;
let done: jest.Mock;

beforeEach(() => {
  billing = createFakeBilling();
  billing.products = [MONTHLY, YEARLY];
  done = jest.fn();
});
afterEach(() => {
  resetEntitlement();
  resetDialogs();
});

const ready = async () => {
  const hook = await renderHook(() => useUpgrade(done, billing));
  await waitFor(() => expect(hook.result.current.state.phase).not.toBe('loading'));
  return hook;
};

describe('what is on offer', () => {
  it('is what the store returned', async () => {
    const {result} = await ready();
    expect(result.current.state).toEqual({phase: 'ready', offer: {yearly: YEARLY, monthly: MONTHLY}});
  });

  it('asks the store for the plans only: no install history, nothing about the buyer', async () => {
    const asked: string[] = [];
    // Every method of the store, wrapped to note its name: whatever the Billing type holds now.
    for (const [name, method] of Object.entries(billing)) {
      if (typeof method === 'function' && name !== 'isAvailable') {
        // Cast: only passed through with the caller's own arguments, never called any other way.
        const call = method as (...args: unknown[]) => unknown;
        Object.assign(billing, {
          [name]: (...args: unknown[]) => {
            asked.push(name);
            return call(...args);
          },
        });
      }
    }
    await ready();
    expect(asked).toEqual(['getProducts']);
  });

  it.each([
    ['yearly', [YEARLY], {yearly: YEARLY, monthly: null}],
    ['monthly', [MONTHLY], {yearly: null, monthly: MONTHLY}],
  ] as const)('is ready with only the %s plan', async (_plan, products, offer) => {
    billing.products = [...products];
    const {result} = await ready();
    expect(result.current.state).toEqual({phase: 'ready', offer});
  });

  it('is nothing in a build with no store, which is not asked for products', async () => {
    billing.isAvailable = async () => false;
    const {result} = await ready();
    expect(result.current.state).toEqual({phase: 'unavailable'});
    expect(billing.calls).toEqual([]);
  });

  it('is "the store did not answer" when it returns no product, and can be asked again', async () => {
    billing.products = [];
    const {result} = await ready();
    expect(result.current.state).toEqual({phase: 'empty'});
    billing.products = [YEARLY];
    await act(() => result.current.retry());
    expect(result.current.state).toEqual({phase: 'ready', offer: {yearly: YEARLY, monthly: null}});
  });
});

describe('buying', () => {
  it('passes the offer the store gave, announces Pro once the entitlement says so, and closes', async () => {
    nextStoreAnswer({state: 'trial', productId: 'zero_pro'}, {kind: 'known', records: 1});
    const {result} = await ready();
    const purchase = jest.spyOn(billing, 'purchase');
    await act(() => result.current.buy(MONTHLY));
    expect(purchase).toHaveBeenCalledWith('zero_pro', 'trial-token');
    expect(storeAsked()).toEqual(['refresh']);
    expect(dialogsSaid()).toEqual(['success: pro.purchased']);
    expect(done).toHaveBeenCalledTimes(1);
    expect(result.current.buying).toBeNull();
  });

  it('a payment still clearing is called that, never Pro', async () => {
    billing.nextPurchase('pending');
    nextStoreAnswer({state: 'pending', productId: 'zero_pro_yearly'}, {kind: 'known', records: 1});
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(dialogsSaid()).toEqual(['info: pro.pending']);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('a purchase that answers "pending" is called that even where the entitlement already reads Pro', async () => {
    // Already Pro through another subscription: the entitlement alone would read as a success.
    billing.nextPurchase('pending');
    nextStoreAnswer({state: 'subscribed', productId: 'zero_pro'}, {kind: 'known', records: 2});
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(dialogsSaid()).toEqual(['info: pro.pending']);
  });

  it('a purchase the store has not confirmed yet is not announced as Pro', async () => {
    // "purchased" from the sheet, and the store's own answer still lags behind it.
    nextStoreAnswer({}, {kind: 'unknown', reason: 'NETWORK_ERROR'});
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(dialogsSaid()).toEqual(['info: pro.pending']);
  });

  it('cancelling says nothing and asks the store nothing', async () => {
    billing.nextPurchase('cancelled');
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(dialogsSaid()).toEqual([]);
    expect(storeAsked()).toEqual([]);
    expect(done).not.toHaveBeenCalled();
  });

  it('"already owned" restores it', async () => {
    billing.nextPurchase('alreadyOwned');
    nextStoreAnswer({state: 'subscribed', productId: 'zero_pro_yearly'}, {kind: 'known', records: 1});
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(storeAsked()).toEqual(['restore']);
    expect(dialogsSaid()).toEqual(['success: pro.purchased']);
  });

  it('"already owned" that the store then does not show is said plainly', async () => {
    billing.nextPurchase('alreadyOwned');
    nextStoreAnswer({}, {kind: 'known', records: 0});
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(dialogsSaid()).toEqual(['info: pro.nothingToRestore']);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('"already owned" for a payment still clearing says it is clearing, not that nothing was found', async () => {
    // Paid by a slow method, then tapped Buy again: Play answers "already owned".
    billing.nextPurchase('alreadyOwned');
    nextStoreAnswer({state: 'pending', productId: 'zero_pro_yearly'}, {kind: 'known', records: 1});
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(dialogsSaid()).toEqual(['info: pro.pending']);
  });

  it('"already owned" with a store that then cannot say reports that, not "nothing found"', async () => {
    billing.nextPurchase('alreadyOwned');
    nextStoreAnswer({}, {kind: 'unknown', reason: 'NETWORK_ERROR'});
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(dialogsSaid()).toEqual(['error: pro.storeUnreachable']);
  });

  it('a second tap while one purchase is under way starts nothing', async () => {
    const {result} = await ready();
    let finish: (outcome: 'cancelled') => void = () => {};
    const purchase = jest.fn(() => new Promise<'cancelled'>(resolve => (finish = resolve)));
    billing.purchase = purchase;
    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      // Two taps in one frame, before any state has changed.
      first = result.current.buy(YEARLY);
      await result.current.buy(MONTHLY);
    });
    expect(purchase).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish('cancelled');
      await first;
    });
    // And the next one goes through.
    await act(async () => {
      first = result.current.buy(MONTHLY);
      finish('cancelled');
      await first;
    });
    expect(purchase).toHaveBeenCalledTimes(2);
  });

  it('a store that cannot sell, and a purchase that fails, each close the sheet and say so', async () => {
    const {result} = await ready();
    billing.nextPurchase('unavailable');
    await act(() => result.current.buy(YEARLY));
    billing.nextPurchase('failed');
    await act(() => result.current.buy(YEARLY));
    expect(dialogsSaid()).toEqual(['error: pro.purchaseUnavailable', 'error: pro.purchaseFailed']);
    expect(done).toHaveBeenCalledTimes(2);
  });

  it('names what is being bought while the store is busy with it', async () => {
    const {result} = await ready();
    let finish: (outcome: 'cancelled') => void = () => {};
    billing.purchase = () => new Promise(resolve => (finish = resolve));
    let buying: Promise<void> = Promise.resolve();
    await act(async () => {
      buying = result.current.buy(MONTHLY);
    });
    expect(result.current.buying).toBe('zero_pro');
    await act(async () => {
      finish('cancelled');
      await buying;
    });
    expect(result.current.buying).toBeNull();
  });
});

// B-07: Play can end its sheet without ever saying how (the request is then closed as "failed"
// by the next one, PlayBilling.purchase), and a sheet can be closed while a purchase is open.
describe('a purchase that ends after the sheet has gone (B-07)', () => {
  const endsAfterTheSheetHasGone = async (outcome: 'failed' | 'unavailable' | 'purchased' | 'cancelled') => {
    const hook = await ready();
    let finish: (ended: typeof outcome) => void = () => {};
    jest.spyOn(billing, 'purchase').mockReturnValue(
      new Promise(resolve => {
        finish = resolve;
      }),
    );
    let buying: Promise<void> = Promise.resolve();
    await act(async () => {
      buying = hook.result.current.buy(YEARLY);
    });
    await hook.unmount();
    await act(async () => {
      finish(outcome);
      await buying;
    });
  };

  it.each(['failed', 'unavailable'] as const)(
    '"%s" says nothing: nobody is waiting for it, but the store is still asked what is owned',
    async outcome => {
      await endsAfterTheSheetHasGone(outcome);
      expect(dialogsSaid()).toEqual([]);
      expect(storeAsked()).toEqual(['refresh']);
      expect(done).not.toHaveBeenCalled();
    },
  );

  it('a payment that did go through is still announced, and the sheet is not closed twice', async () => {
    nextStoreAnswer({state: 'subscribed'}, {kind: 'known', records: 1});
    await endsAfterTheSheetHasGone('purchased');
    expect(dialogsSaid()).toEqual(['success: pro.purchased']);
    expect(storeAsked()).toEqual(['refresh']);
    expect(done).not.toHaveBeenCalled();
  });

  it('a cancelled one stays silent and asks nothing, as before', async () => {
    await endsAfterTheSheetHasGone('cancelled');
    expect(dialogsSaid()).toEqual([]);
    expect(storeAsked()).toEqual([]);
  });
});

// G-08 (iOS sim and iPhone 16 TestFlight, 2026-12-14): the app's dialog is a Modal presented from the
// root, which is already presenting the sheet's own Modal. iOS refused it ("Attempt to present …
// which is already presenting"), so "You have zero Pro" sat in the sheet with no dialog, and after
// Close the app took no more taps until a relaunch. The sheet is closed, and gone, before a word is said.
describe('one window at a time: the sheet is gone before anything is said (G-08)', () => {
  const closesFirst = () => {
    const order: string[] = [];
    done.mockImplementation(async () => {
      order.push(`closed after ${dialogsSaid().length} said`);
    });
    return order;
  };

  it.each([
    ['purchased', {state: 'trial'}, {kind: 'known', records: 1}, 'success: pro.purchased'],
    ['pending', {state: 'pending'}, {kind: 'known', records: 1}, 'info: pro.pending'],
    ['failed', {}, {kind: 'known', records: 0}, 'error: pro.purchaseFailed'],
    ['unavailable', {}, {kind: 'known', records: 0}, 'error: pro.purchaseUnavailable'],
    ['alreadyOwned', {}, {kind: 'known', records: 0}, 'info: pro.nothingToRestore'],
  ] as const)('"%s": closes the sheet, then says %#', async (outcome, entitlement, answer, words) => {
    billing.nextPurchase(outcome);
    nextStoreAnswer(entitlement, answer);
    const order = closesFirst();
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(order).toEqual(['closed after 0 said']);
    expect(dialogsSaid()).toEqual([words]);
  });

  it('closes the sheet even when the dialog is never answered', async () => {
    holdAlerts();
    nextStoreAnswer({state: 'trial', productId: 'zero_pro'}, {kind: 'known', records: 1});
    const {result} = await ready();
    void result.current.buy(MONTHLY);
    await waitFor(() => expect(dialogsSaid()).toEqual(['success: pro.purchased']));
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('a cancel closes nothing and says nothing', async () => {
    billing.nextPurchase('cancelled');
    const {result} = await ready();
    await act(() => result.current.buy(YEARLY));
    expect(done).not.toHaveBeenCalled();
    expect(dialogsSaid()).toEqual([]);
  });
});
