/**
 * The stored entitlement (3.0 laws L3 and L4): only a decision made from a
 * store answer is ever stored, an answer the store could not give changes
 * nothing, and every refresh reconciles, changed or not. Each test loads the
 * modules afresh, as a cold start does.
 */
import {throughEmptyAnswer} from '../../harness/emptyAnswer';
import {createFakeBilling, fakeRecord} from '../../harness/fakeBilling';
import {getEntitlement} from '../../../src/pro/entitlementStore';
import type {Entitlement, StoreAnswer} from '../../../src/pro/schema';

const KEY = 'pro_entitlement';
const NOW = Date.UTC(2027, 3, 10, 12);
const DAY = 86_400_000;

interface Loaded {
  store: typeof import('../../../src/pro/entitlementStore');
  reconcile: typeof import('../../../src/pro/reconcile');
  storage: typeof import('../../../src/platform/storage');
  errorLog: typeof import('../../../src/platform/errorLog');
}

/** The modules as a cold start finds them, with `stored` already on the phone when given. */
const coldStart = (stored?: string): Loaded => {
  let loaded: Loaded | undefined;
  jest.isolateModules(() => {
    // Each `require` returns the module's own type; one registry, so they share the phone's storage.
    const storage = require('../../../src/platform/storage') as Loaded['storage'];
    if (stored !== undefined) {
      storage.StorageService.setItemSync(KEY, stored);
    }
    loaded = {
      storage,
      store: require('../../../src/pro/entitlementStore') as Loaded['store'],
      reconcile: require('../../../src/pro/reconcile') as Loaded['reconcile'],
      errorLog: require('../../../src/platform/errorLog') as Loaded['errorLog'],
    };
  });
  return loaded as Loaded; // isolateModules runs synchronously
};

const storedOn = ({storage}: Loaded): Entitlement | null => {
  const json = storage.StorageService.getItemSync(KEY);
  // What the store module wrote; its own reader is tested in schema.test.ts.
  return json === null ? null : (JSON.parse(json) as Entitlement);
};

/** Records each entitlement the producers are told. */
const watchReconcile = ({reconcile}: Loaded): string[] => {
  const told: string[] = [];
  reconcile.registerProducer({
    key: 'watch',
    sync: entitlement => {
      told.push(entitlement.state);
    },
  });
  return told;
};

it('reads as "none" on a phone that never asked the store', () => {
  expect(getEntitlement()).toEqual({
    state: 'none',
    productId: null,
    expiresAtMs: null,
    willRenew: null,
    endedAtMs: null,
  });
  expect(coldStart().store.getEntitlement().state).toBe('none');
});

it('stores the decision, and a cold start reads it back before the store has answered', async () => {
  const first = coldStart();
  const billing = createFakeBilling();
  billing.owns(fakeRecord('zero_pro_yearly'));
  expect((await first.store.refreshEntitlement(billing, () => NOW)).state).toBe('subscribed');
  const json = first.storage.StorageService.getItemSync(KEY);

  const next = coldStart(json ?? undefined);
  expect(next.store.getEntitlement()).toMatchObject({state: 'subscribed', productId: 'zero_pro_yearly'});
});

it.each(['', 'not json', '{"state":"lifetime"}', '{"state":"gold"}', '[]'])(
  'reads a stored value of %p as "none" and does not crash',
  stored => {
    expect(coldStart(stored).store.getEntitlement().state).toBe('none');
  },
);

it('keeps Pro when the store cannot say, however long that lasts', async () => {
  const app = coldStart();
  const billing = createFakeBilling();
  billing.owns(fakeRecord('zero_pro'));
  await app.store.refreshEntitlement(billing, () => NOW);
  const before = storedOn(app);

  billing.cannotSay('network');
  for (const days of [1, 30, 400]) {
    expect((await app.store.refreshEntitlement(billing, () => NOW + days * DAY)).state).toBe('subscribed');
  }
  expect(storedOn(app)).toEqual(before);
});

it('ends Pro only when the store answers without it (twice: entitlementStore.emptyAnswer), and records when', async () => {
  const app = coldStart();
  const billing = createFakeBilling();
  billing.owns(fakeRecord('zero_pro'));
  await app.store.refreshEntitlement(billing, () => NOW);
  billing.owns();
  expect(await throughEmptyAnswer(() => app.store.refreshEntitlement(billing, () => NOW + DAY))).toMatchObject({
    state: 'expired',
    endedAtMs: NOW + DAY,
  });
  expect(storedOn(app)).toMatchObject({state: 'expired', endedAtMs: NOW + DAY});
});

it('writes to storage only when the decision changed', async () => {
  const app = coldStart();
  const write = jest.spyOn(app.storage.StorageService, 'setItemSync');
  const billing = createFakeBilling();
  await app.store.refreshEntitlement(billing, () => NOW); // none → none
  expect(write).not.toHaveBeenCalled();
  billing.owns(fakeRecord('zero_pro_yearly'));
  await app.store.refreshEntitlement(billing, () => NOW);
  await app.store.refreshEntitlement(billing, () => NOW + DAY);
  await app.store.refreshEntitlement(billing, () => NOW + 2 * DAY);
  expect(write.mock.calls.filter(([key]) => key === KEY)).toHaveLength(1);
});

it('reconciles on every refresh: changed, unchanged, and when the store cannot say', async () => {
  const app = coldStart();
  const told = watchReconcile(app);
  const billing = createFakeBilling();
  await app.store.refreshEntitlement(billing, () => NOW);
  billing.owns(fakeRecord('zero_pro_yearly'));
  await app.store.refreshEntitlement(billing, () => NOW);
  await app.store.refreshEntitlement(billing, () => NOW);
  billing.cannotSay();
  await app.store.refreshEntitlement(billing, () => NOW);
  expect(told).toEqual(['none', 'subscribed', 'subscribed', 'subscribed']);
});

/** Lets everything that can run without a held answer run. */
const settled = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
};

it('asks the store one call at a time, so a slow answer is never applied after a newer one', async () => {
  const app = coldStart();
  const told = watchReconcile(app);
  const billing = createFakeBilling();

  billing.owns(fakeRecord('zero_pro_yearly'));
  const releaseFirst = billing.hold();
  const first = app.store.refreshEntitlement(billing, () => NOW);
  await settled(); // the first question is with the store, unanswered
  // Meanwhile the purchase is refunded and the app asks again; this answer is not held up.
  billing.owns(fakeRecord('zero_pro_yearly', 'revoked'));
  billing.hold()();
  const second = app.store.refreshEntitlement(billing, () => NOW + DAY);
  await settled();
  // The second question waits its turn: asked together, its fast "refunded" would be
  // applied first and the slow "subscribed" would then overwrite it.
  expect(billing.calls).toEqual(['getEntitlements']);
  expect(app.store.getEntitlement().state).toBe('none');
  releaseFirst();

  expect((await first).state).toBe('subscribed');
  expect((await second).state).toBe('revoked');
  expect(app.store.getEntitlement().state).toBe('revoked');
  expect(told).toEqual(['subscribed', 'revoked']);
});

it('does not let a slow producer hold up the next answer from the store', async () => {
  const app = coldStart();
  let finishProducer: () => void = () => {};
  const producerHeld = new Promise<void>(resolve => {
    finishProducer = resolve;
  });
  const told: string[] = [];
  app.reconcile.registerProducer({
    key: 'slow',
    sync: async entitlement => {
      told.push(entitlement.state);
      await producerHeld;
    },
  });
  const billing = createFakeBilling();
  billing.owns(fakeRecord('zero_pro', 'pending'));
  const first = app.store.refreshEntitlement(billing, () => NOW);
  await settled();
  expect(told).toEqual(['pending']); // the producer is still busy

  billing.owns(fakeRecord('zero_pro'));
  const second = app.store.refreshEntitlement(billing, () => NOW);
  await settled();
  // The payment cleared and Pro is on, although the producer has not finished.
  expect(app.store.getEntitlement().state).toBe('subscribed');

  finishProducer();
  expect((await first).state).toBe('pending');
  expect((await second).state).toBe('subscribed');
  expect(told).toEqual(['pending', 'subscribed']);
});

it('keeps the entitlement, logs, and still reconciles if the store breaks its promise never to reject', async () => {
  const app = coldStart();
  const billing = createFakeBilling();
  billing.owns(fakeRecord('zero_pro_yearly'));
  await app.store.refreshEntitlement(billing, () => NOW);
  const told = watchReconcile(app);

  const broken = {...billing, getEntitlements: () => Promise.reject(new Error('bridge torn down'))};
  await expect(app.store.refreshEntitlement(broken, () => NOW + DAY)).resolves.toMatchObject({state: 'subscribed'});
  expect(app.errorLog.getErrorLog().map(entry => entry.message)).toContain('bridge torn down');
  expect(told).toEqual(['subscribed']);
  // And the queue is not stuck behind the failure.
  billing.owns();
  const ended = await throughEmptyAnswer(() => app.store.refreshEntitlement(billing, () => NOW + 2 * DAY));
  expect(ended.state).toBe('expired');
});

it('remembers what the store last said, as a count or a reason, for Diagnostics', async () => {
  const app = coldStart();
  expect(app.store.getStoreStatus()).toEqual({entitlement: app.store.getEntitlement(), lastAnswer: null});
  const billing = createFakeBilling();
  billing.owns(fakeRecord('zero_pro_yearly'), fakeRecord('zero_pro', 'expired'));
  await app.store.refreshEntitlement(billing, () => NOW);
  expect(app.store.getStoreStatus()).toMatchObject({
    entitlement: {state: 'subscribed'},
    lastAnswer: {kind: 'known', records: 2},
  });
  billing.cannotSay('network');
  await app.store.refreshEntitlement(billing, () => NOW);
  expect(app.store.getStoreStatus()).toMatchObject({
    entitlement: {state: 'subscribed'},
    lastAnswer: {kind: 'unknown', reason: 'network'},
  });
});

it('uses the clock when no time is given', async () => {
  const app = coldStart();
  const billing = createFakeBilling();
  billing.owns(fakeRecord('zero_pro'));
  await app.store.refreshEntitlement(billing);
  billing.owns();
  const before = Date.now();
  const ended = (await throughEmptyAnswer(() => app.store.refreshEntitlement(billing))).endedAtMs ?? 0;
  expect(ended).toBeGreaterThanOrEqual(before);
  expect(ended).toBeLessThanOrEqual(Date.now());
});

describe('restore (the Restore purchases button)', () => {
  it('asks the store to restore, not the ordinary question, and decides the same way', async () => {
    const app = coldStart();
    const billing = createFakeBilling();
    billing.owns(fakeRecord('zero_pro_yearly'));
    // With the real clock, as the app calls it.
    const entitlement = await app.store.restoreEntitlement(billing);
    expect(billing.calls).toEqual(['restore']);
    expect(entitlement.state).toBe('subscribed');
    expect(app.store.getStoreStatus().lastAnswer).toEqual({kind: 'known', records: 1});
  });

  it('a store that cannot say changes nothing', async () => {
    const app = coldStart();
    const billing = createFakeBilling();
    billing.owns(fakeRecord('zero_pro_yearly'));
    await app.store.refreshEntitlement(billing, () => NOW);
    billing.cannotSay('NETWORK_ERROR');
    expect((await app.store.restoreEntitlement(billing, () => NOW)).state).toBe('subscribed');
    expect(app.store.getStoreStatus().lastAnswer).toEqual({kind: 'unknown', reason: 'NETWORK_ERROR'});
  });

  it('an App Store that synced and found no purchase says so, and still changes nothing (M5, L3)', async () => {
    const app = coldStart();
    const billing = createFakeBilling();
    billing.owns(fakeRecord('zero_pro_yearly'));
    await app.store.refreshEntitlement(billing, () => NOW);
    billing.cannotSay(app.store.NO_PURCHASES);
    // Asked as the Restore button asks: with the real clock.
    const restored = await app.store.restoreAndSay(billing);
    expect(restored.entitlement.state).toBe('subscribed');
    expect(restored.answer).toEqual({kind: 'unknown', reason: 'noPurchases'});
    expect(app.store.restoreFoundNothing(restored.answer)).toBe(true);
  });

  it('nothing found is a known answer or a synced empty store; anything else could not say', () => {
    const app = coldStart();
    expect(app.store.restoreFoundNothing({kind: 'known', records: 0})).toBe(true);
    expect(app.store.restoreFoundNothing({kind: 'unknown', reason: 'noPurchases'})).toBe(true);
    // The App Store's cache alone: a sync that failed or was cancelled.
    expect(app.store.restoreFoundNothing({kind: 'unknown', reason: 'noTransactions'})).toBe(false);
    expect(app.store.restoreFoundNothing({kind: 'unknown', reason: 'NETWORK_ERROR'})).toBe(false);
    expect(app.store.restoreFoundNothing(null)).toBe(false);
  });

  it('the restore is told its own answer, not a refresh that landed while its sheet was up', async () => {
    const app = coldStart();
    const billing = createFakeBilling();
    // The restore's sync found nothing; the cache, asked by a refresh, cannot say.
    jest.spyOn(billing, 'restore').mockResolvedValue({kind: 'unknown', reason: app.store.NO_PURCHASES});
    billing.cannotSay('noTransactions');
    const restoring = app.store.restoreAndSay(billing, () => NOW);
    // The app comes back to the front behind the sign-in sheet and asks the cache.
    const refreshing = app.store.refreshEntitlement(billing, () => NOW);
    const [restored] = await Promise.all([restoring, refreshing]);
    expect(restored.answer).toEqual({kind: 'unknown', reason: 'noPurchases'});
    expect(app.store.getStoreStatus().lastAnswer).toEqual({kind: 'unknown', reason: 'noTransactions'});
  });
});

it('tells its listeners of each new decision, and not of an answer that changes nothing', async () => {
  const app = coldStart();
  const billing = createFakeBilling();
  const heard = jest.fn();
  const stop = app.store.subscribeEntitlement(heard);
  billing.owns(fakeRecord('zero_pro_yearly'));
  await app.store.refreshEntitlement(billing, () => NOW);
  await app.store.refreshEntitlement(billing, () => NOW);
  expect(heard).toHaveBeenCalledTimes(1);
  stop();
  billing.owns();
  await throughEmptyAnswer(() => app.store.refreshEntitlement(billing, () => NOW));
  expect(heard).toHaveBeenCalledTimes(1);
});

// B-01: the App Store never reports a declined Ask to Buy, and it knows of a waiting purchase
// only in the run that started it. A later run that finds no transaction of zero's ends the wait.
describe('a payment that was still clearing, on a later run (B-01)', () => {
  const pendingThenRelaunch = async (hadProBefore: boolean): Promise<{app: Loaded; endedAtMs: number | null}> => {
    const first = coldStart();
    const billing = createFakeBilling();
    if (hadProBefore) {
      billing.owns(fakeRecord('zero_pro_monthly'));
      await first.store.refreshEntitlement(billing, () => NOW - 40 * DAY);
      billing.owns();
      await throughEmptyAnswer(() => first.store.refreshEntitlement(billing, () => NOW - 30 * DAY));
    }
    billing.owns(fakeRecord('zero_pro_yearly', 'pending'));
    const waiting = await first.store.refreshEntitlement(billing, () => NOW);
    expect(waiting.state).toBe('pending');
    return {app: coldStart(first.storage.StorageService.getItemSync(KEY) ?? undefined), endedAtMs: waiting.endedAtMs};
  };

  it.each(['noTransactions', 'noPurchases'])(
    "ends when the App Store holds no transaction of zero's (%s): back to none, nothing recorded as ended",
    async reason => {
      const {app} = await pendingThenRelaunch(false);
      expect(app.store.getEntitlement().state).toBe('pending');
      const billing = createFakeBilling();
      billing.cannotSay(reason);
      const ask = reason === 'noPurchases' ? app.store.restoreEntitlement : app.store.refreshEntitlement;
      expect(await ask(billing, () => NOW + DAY)).toEqual({
        state: 'none',
        productId: null,
        expiresAtMs: null,
        willRenew: null,
        endedAtMs: null,
      });
      expect(storedOn(app)).toMatchObject({state: 'none', endedAtMs: null});
    },
  );

  it.each(['noTransactions', 'noPurchases'])(
    'for someone who had Pro before it reads "ended" again, and the moment it ended is unchanged (%s)',
    async reason => {
      const {app, endedAtMs} = await pendingThenRelaunch(true);
      expect(endedAtMs).toBe(NOW - 30 * DAY);
      const billing = createFakeBilling();
      billing.cannotSay(reason);
      expect(await app.store.refreshEntitlement(billing, () => NOW + DAY)).toMatchObject({
        state: 'expired',
        endedAtMs: NOW - 30 * DAY,
      });
      expect(storedOn(app)).toMatchObject({state: 'expired', endedAtMs: NOW - 30 * DAY});
    },
  );

  it('stays "still clearing" while the store cannot be asked, and while the store still reports it waiting', async () => {
    const {app} = await pendingThenRelaunch(false);
    const billing = createFakeBilling();
    for (const reason of ['network', 'timeout', 'error']) {
      billing.cannotSay(reason);
      expect((await app.store.refreshEntitlement(billing, () => NOW + DAY)).state).toBe('pending');
    }
    billing.owns(fakeRecord('zero_pro_yearly', 'pending'));
    expect((await app.store.refreshEntitlement(billing, () => NOW + DAY)).state).toBe('pending');
  });

  it('an approval that arrives after the wait ended still turns Pro on', async () => {
    const {app} = await pendingThenRelaunch(false);
    const billing = createFakeBilling();
    billing.cannotSay('noTransactions');
    await app.store.refreshEntitlement(billing, () => NOW + DAY);
    billing.owns(fakeRecord('zero_pro_yearly'));
    expect((await app.store.refreshEntitlement(billing, () => NOW + 2 * DAY)).state).toBe('subscribed');
  });
});

// B-07: store questions go one after another, so one that never answers would stop every later
// refresh and every Restore until the app is restarted.
describe('a store that never answers (B-07)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const owning = async (): Promise<{app: Loaded; billing: ReturnType<typeof createFakeBilling>}> => {
    const app = coldStart();
    const billing = createFakeBilling();
    billing.owns(fakeRecord('zero_pro_yearly'));
    await app.store.refreshEntitlement(billing, () => NOW);
    billing.calls.length = 0;
    return {app, billing};
  };

  it('ends as "cannot say" after a fixed time, changes nothing, and the next question still gets its turn', async () => {
    const {app, billing} = await owning();
    const told = watchReconcile(app);
    const silent = {...billing, getEntitlements: () => new Promise<StoreAnswer>(() => {})};
    const first = app.store.refreshEntitlement(silent, () => NOW + DAY);
    const second = app.store.refreshEntitlement(billing, () => NOW + DAY);

    await jest.advanceTimersByTimeAsync(app.store.STORE_ANSWER_TIMEOUT_MS - 1);
    // Still waiting its turn behind the silent one.
    expect(billing.calls).toEqual([]);
    expect(app.store.getStoreStatus().lastAnswer).toEqual({kind: 'known', records: 1});

    await jest.advanceTimersByTimeAsync(1);
    expect((await first).state).toBe('subscribed');
    expect((await second).state).toBe('subscribed');
    expect(billing.calls).toEqual(['getEntitlements']);
    expect(told).toEqual(['subscribed', 'subscribed']);
  });

  it('says "timeout" in Diagnostics, and an answer that comes after it is dropped, not applied late', async () => {
    const {app, billing} = await owning();
    let answerLate: (answer: StoreAnswer) => void = () => {};
    const slow = {
      ...billing,
      getEntitlements: () =>
        new Promise<StoreAnswer>(resolve => {
          answerLate = resolve;
        }),
    };
    const asked = app.store.refreshEntitlement(slow, () => NOW + DAY);
    await jest.advanceTimersByTimeAsync(app.store.STORE_ANSWER_TIMEOUT_MS);
    expect((await asked).state).toBe('subscribed');
    expect(app.store.getStoreStatus().lastAnswer).toEqual({kind: 'unknown', reason: 'timeout'});

    // The old question is answered at last, with "nothing owned": nobody is listening any more.
    answerLate({kind: 'known', entitlements: []});
    await jest.advanceTimersByTimeAsync(0);
    expect(app.store.getEntitlement().state).toBe('subscribed');
    expect(app.store.getStoreStatus().lastAnswer).toEqual({kind: 'unknown', reason: 'timeout'});
  });

  it('a restore waits longer (the App Store may be asking for a password), then ends the same way', async () => {
    const {app, billing} = await owning();
    const silent = {...billing, restore: () => new Promise<StoreAnswer>(() => {})};
    const restoring = app.store.restoreAndSay(silent, () => NOW + DAY);
    await jest.advanceTimersByTimeAsync(app.store.STORE_ANSWER_TIMEOUT_MS);
    expect(app.store.getStoreStatus().lastAnswer).toEqual({kind: 'known', records: 1});
    await jest.advanceTimersByTimeAsync(app.store.RESTORE_TIMEOUT_MS - app.store.STORE_ANSWER_TIMEOUT_MS);
    const restored = await restoring;
    expect(restored.entitlement.state).toBe('subscribed');
    expect(restored.answer).toEqual({kind: 'unknown', reason: 'timeout'});
    expect(app.store.restoreFoundNothing(restored.answer)).toBe(false);
  });

  it('an answer in time leaves no timer behind', async () => {
    const {app, billing} = await owning();
    await app.store.refreshEntitlement(billing, () => NOW);
    await app.store.restoreEntitlement(billing, () => NOW);
    expect(jest.getTimerCount()).toBe(0);
  });
});
