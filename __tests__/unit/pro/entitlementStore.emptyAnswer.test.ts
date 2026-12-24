/**
 * Launch item B-21 (Moto g84, build 45, 2026-12-24): for a few seconds after the Play Store's data
 * is cleared, Google Play answers "no purchases" to someone whose subscription is active. That
 * answer looks the same as a real end, so while Pro is on it is asked for once more before Pro ends.
 */
import {createFakeBilling, fakeRecord} from '../../harness/fakeBilling';
import type {Billing} from '../../../src/pro/billing';
import type {StoreAnswer} from '../../../src/pro/schema';
import {
  EMPTY_ANSWER_RECHECK_MS,
  getEntitlement,
  getStoreStatus,
  refreshEntitlement,
  restoreAndSay,
} from '../../../src/pro/entitlementStore';

const NOW = Date.UTC(2027, 3, 10, 12);
const now = (): number => NOW;
const NOTHING: StoreAnswer = {kind: 'known', entitlements: []};
const OWNED: StoreAnswer = {kind: 'known', entitlements: [fakeRecord('zero_pro_yearly')]};

/** A store that gives these answers in turn, then the last one for ever. */
const answering = (...answers: StoreAnswer[]): {billing: Billing; asked: jest.Mock} => {
  let turn = 0;
  const asked = jest.fn(async () => answers[Math.min(turn++, answers.length - 1)] ?? NOTHING);
  return {billing: {...createFakeBilling(), getEntitlements: asked, restore: asked}, asked};
};

const settle = async <T>(work: Promise<T>): Promise<T> => {
  await jest.advanceTimersByTimeAsync(EMPTY_ANSWER_RECHECK_MS);
  return work;
};

beforeEach(async () => {
  jest.useFakeTimers();
  await refreshEntitlement(answering(OWNED).billing, now);
  expect(getEntitlement().state).toBe('subscribed');
});

afterEach(() => jest.useRealTimers());

it('keeps Pro when the empty answer is followed by the purchase', async () => {
  const {billing, asked} = answering(NOTHING, OWNED);
  const work = refreshEntitlement(billing, now);
  await jest.advanceTimersByTimeAsync(EMPTY_ANSWER_RECHECK_MS - 1);
  expect(asked).toHaveBeenCalledTimes(1);
  expect(getEntitlement().state).toBe('subscribed');
  expect(await settle(work)).toMatchObject({state: 'subscribed', endedAtMs: null});
  expect(asked).toHaveBeenCalledTimes(2);
  expect(getStoreStatus().lastAnswer).toEqual({kind: 'known', records: 1});
});

it('ends Pro when the store says "nothing" twice', async () => {
  const {billing, asked} = answering(NOTHING);
  expect(await settle(refreshEntitlement(billing, now))).toMatchObject({state: 'expired', endedAtMs: NOW});
  expect(asked).toHaveBeenCalledTimes(2);
});

it('keeps Pro when the store cannot say the second time', async () => {
  const {billing} = answering(NOTHING, {kind: 'unknown', reason: 'network'});
  expect((await settle(refreshEntitlement(billing, now))).state).toBe('subscribed');
});

it('does the same for Restore purchases', async () => {
  const {billing} = answering(NOTHING, OWNED);
  const {entitlement, answer} = await settle(restoreAndSay(billing, now));
  expect(entitlement.state).toBe('subscribed');
  expect(answer).toEqual({kind: 'known', records: 1});
});

it('asks once when Pro is not on: there is nothing to lose', async () => {
  await settle(refreshEntitlement(answering(NOTHING).billing, now)); // ends Pro
  const {billing, asked} = answering(NOTHING);
  await refreshEntitlement(billing, now);
  expect(asked).toHaveBeenCalledTimes(1);
});

it('asks once when the store names a record that ended', async () => {
  const {billing, asked} = answering({
    kind: 'known',
    entitlements: [fakeRecord('zero_pro_yearly', 'expired', {willRenew: false})],
  });
  expect((await refreshEntitlement(billing, now)).state).toBe('expired');
  expect(asked).toHaveBeenCalledTimes(1);
});
