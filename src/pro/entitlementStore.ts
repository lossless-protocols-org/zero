import {appendErrorLog} from '../platform/errorLog';
import {createMmkvPreference} from '../platform/mmkvPreference';
import {StorageService} from '../platform/storage';
import type {Billing} from './billing';
import {isPro, NO_ENTITLEMENT, reduce} from './entitlement';
import {reconcile} from './reconcile';
import {parseEntitlement, type Entitlement, type StoreAnswer} from './schema';

/**
 * The last decided entitlement, kept so a cold start draws the right tier
 * before the store has answered (handbook/blueprint/ZERO_3.0_ENTITLEMENT.md
 * §3). It is a cache of the store's answer, not an authority: the store's own
 * purchase cache is the truth, and this is replaced by the next answer.
 *
 * In MMKV, not the Keychain: the source is public, so hiding the value
 * protects nothing, and a Keychain item would outlive a refund and a
 * reinstall. A value that does not read as an entitlement is "none".
 *
 * `refreshEntitlement` is the only writer: the stored value only ever comes
 * out of `reduce`.
 */
const stored = createMmkvPreference<Entitlement>(
  'pro_entitlement',
  {
    read: key => parseEntitlement(StorageService.getItemSync(key)),
    write: (key, value) => StorageService.setItemSync(key, JSON.stringify(value)),
  },
  NO_ENTITLEMENT,
);

const same = (a: Entitlement, b: Entitlement): boolean =>
  a.state === b.state &&
  a.productId === b.productId &&
  a.expiresAtMs === b.expiresAtMs &&
  a.willRenew === b.willRenew &&
  a.endedAtMs === b.endedAtMs;

/** The entitlement as last decided. Screens read it through `useEntitlement` (src/ui/hooks). */
export const getEntitlement = (): Entitlement => stored.get();

/** Runs `listener` whenever a new decision is stored; returns how to stop. */
export const subscribeEntitlement = (listener: () => void): (() => void) => stored.subscribe(listener);

const ignore = (): void => {};

/** What the store last said, for Diagnostics: how many records, or why it could not say. Never the records. */
export type LastStoreAnswer = {kind: 'known'; records: number} | {kind: 'unknown'; reason: string};

let lastAnswer: LastStoreAnswer | null = null;

/**
 * The entitlement and the store answer it was last decided from (null until the store has
 * been asked in this run). For Diagnostics: with no telemetry, this is how a wrong tier is
 * told apart from a store that is not answering.
 */
export const getStoreStatus = (): {entitlement: Entitlement; lastAnswer: LastStoreAnswer | null} => ({
  entitlement: stored.get(),
  lastAnswer,
});

let queue: Promise<unknown> = Promise.resolve();

/**
 * How long the store has to answer the ordinary question. Questions go one at a time, so one
 * the store never answers would hold up every later refresh and every Restore until the app is
 * restarted. Longer than anything the native side waits for itself (Google Play: 20 s in
 * all, its 10 s to connect included), so its own, more exact reason arrives first.
 * @internal Read outside this file only by its tests.
 */
export const STORE_ANSWER_TIMEOUT_MS = 30_000;

/**
 * The same for Restore purchases, which on the App Store waits on a person: `AppStore.sync()`
 * shows the system's sign-in sheet, and typing a password takes as long as it takes.
 * @internal Read outside this file only by its tests.
 */
export const RESTORE_TIMEOUT_MS = 5 * 60_000;

/**
 * How long to wait before asking again when the store says "no purchases" to someone who has Pro.
 * For a few seconds after the Play Store's data is cleared, Google Play answers with an empty list
 * while a subscription is active, and that looks exactly like one that has ended. On a Moto g84
 * (2026-12-24) every question asked 8 s or more after the clearing was answered properly.
 * @internal Read outside this file only by its tests.
 */
export const EMPTY_ANSWER_RECHECK_MS = 15_000;

const TIMED_OUT: StoreAnswer = {kind: 'unknown', reason: 'timeout'};

/**
 * The store's answer, or "cannot say" once `timeoutMs` has passed without one. An answer that
 * comes after that is dropped: it is "cannot say" already, which changes nothing (L3), and the
 * next question reads the store's own cache afresh.
 */
const answerWithin = (ask: () => Promise<StoreAnswer>, timeoutMs: number): Promise<StoreAnswer> =>
  new Promise<StoreAnswer>((resolve, reject) => {
    const timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
    // Asked inside a promise, so a store that throws instead of rejecting is caught the same way.
    new Promise<StoreAnswer>(asked => asked(ask())).then(
      answer => {
        clearTimeout(timer);
        resolve(answer);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

interface Decided {
  entitlement: Entitlement;
  /** What the store said to this very question; null when asking it broke. */
  answer: LastStoreAnswer | null;
}

/**
 * Asks the store, decides, stores the decision if it changed, and reconciles
 * (always: effects follow what is true now, not what just changed, law L4).
 * Never rejects. The store is asked and answered one call at a time, so two
 * answers can never be applied out of order. Reconciling is outside that
 * line: a slow producer delays its caller, never the next answer from the
 * store.
 */
export const refreshEntitlement = (billing: Billing, now: () => number = Date.now): Promise<Entitlement> =>
  decide(() => billing.getEntitlements(), now, STORE_ANSWER_TIMEOUT_MS).then(decided => decided.entitlement);

/**
 * The same, after asking the store to restore first: the Restore purchases
 * button. On the App Store that may ask for the account password, which is
 * why it runs only on a tap; on Google Play it is the ordinary question.
 */
export const restoreEntitlement = (billing: Billing, now: () => number = Date.now): Promise<Entitlement> =>
  restoreAndSay(billing, now).then(restored => restored.entitlement);

/**
 * The reason the App Store gives when a restore reached the store, synced, and
 * found no purchase on this Apple Account (ios/ZeroBilling BillingAnswer.afterRestore;
 * audit 2026-11-29 M5). Still "cannot say" to the reducer, so nothing changes (L3):
 * only the words are different from a store that could not be reached.
 * @internal Exported for tests; the app reads it through `restoreFoundNothing`.
 */
export const NO_PURCHASES = 'noPurchases';

/**
 * The same restore, with the store's answer to this very call: a refresh made
 * while the restore sheet was up (the app coming back to the front) must not
 * put its own answer in the restore's place.
 */
export const restoreAndSay = (
  billing: Billing,
  now: () => number = Date.now,
): Promise<{entitlement: Entitlement; answer: LastStoreAnswer | null}> =>
  decide(() => billing.restore(), now, RESTORE_TIMEOUT_MS);

/** Whether a restore's answer says the store has no purchase for this account, not that it could not say. */
export const restoreFoundNothing = (answer: LastStoreAnswer | null): boolean =>
  answer?.kind === 'known' || (answer?.kind === 'unknown' && answer.reason === NO_PURCHASES);

const summarise = (answer: StoreAnswer): LastStoreAnswer =>
  answer.kind === 'known'
    ? {kind: 'known', records: answer.entitlements.length}
    : {kind: 'unknown', reason: answer.reason};

/**
 * The store's answer, asked for a second time when it would take Pro away by naming no purchase
 * at all. The second answer stands, whatever it is: "nothing" again ends Pro, and "cannot say"
 * changes nothing (L3).
 */
const answerToActOn = async (ask: () => Promise<StoreAnswer>, timeoutMs: number): Promise<StoreAnswer> => {
  const first = await answerWithin(ask, timeoutMs);
  if (first.kind === 'unknown' || first.entitlements.length > 0 || !isPro(stored.get().state)) {
    return first;
  }
  await new Promise<void>(resolve => setTimeout(resolve, EMPTY_ANSWER_RECHECK_MS));
  return answerWithin(ask, timeoutMs);
};

const decide = (ask: () => Promise<StoreAnswer>, now: () => number, timeoutMs: number): Promise<Decided> => {
  const decided = queue.then(async (): Promise<Decided> => {
    let said: LastStoreAnswer | null = null;
    try {
      const answer = await answerToActOn(ask, timeoutMs);
      said = summarise(answer);
      lastAnswer = said;
      const last = stored.get();
      const next = reduce(answer, last, now());
      if (!same(last, next)) {
        stored.set(next);
      }
    } catch (error) {
      // Nothing above throws by contract; if something does, the entitlement stays as it was.
      appendErrorLog(error, false);
    }
    return {entitlement: stored.get(), answer: said};
  });
  // Whatever happens to this call, the next one still gets its turn.
  queue = decided.then(ignore, ignore);
  return decided.then(async result => {
    await reconcile(result.entitlement);
    return result;
  });
};
