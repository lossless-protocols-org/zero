/**
 * B-01 (launch fix run): a payment that is "still clearing" stops being shown
 * once the App Store no longer holds it. That store never reports a declined
 * Ask to Buy and keeps a waiting purchase only for the run that started it
 * (Apple, "Testing Ask to Buy in the sandbox environment", read 2026-12-12:
 * "don't show the pending state"), so the stored `pending` ends when the
 * store says it holds no transaction of zero's. It is the one answer of
 * "cannot say" that changes anything, and it never touches Pro (law L3).
 */
import {NO_ENTITLEMENT, isPro, reduce} from '../../../src/pro/entitlement';
import type {Entitlement, EntitlementState, StoreAnswer} from '../../../src/pro/schema';

const NOW = Date.UTC(2027, 3, 10, 12);
const DAY = 86_400_000;
const YEARLY = 'zero_pro_yearly';
const HOLDS_NOTHING = ['noTransactions', 'noPurchases'];
const cannotSay = (reason: string): StoreAnswer => ({kind: 'unknown', reason});
const pending = (more: Partial<Entitlement> = {}): Entitlement => ({
  ...NO_ENTITLEMENT,
  state: 'pending',
  productId: YEARLY,
  ...more,
});

it.each(HOLDS_NOTHING)('a stored pending goes back to nothing when the App Store holds nothing (%s)', reason => {
  expect(reduce(cannotSay(reason), pending(), NOW)).toBe(NO_ENTITLEMENT);
});

it.each(HOLDS_NOTHING)('for someone who had Pro before it goes back to "ended", the ending untouched (%s)', reason => {
  const ended = NOW - 30 * DAY;
  expect(reduce(cannotSay(reason), pending({endedAtMs: ended}), NOW)).toEqual({
    ...NO_ENTITLEMENT,
    state: 'expired',
    productId: YEARLY,
    endedAtMs: ended,
  });
});

it('a purchase the store still reports as waiting keeps reading as pending', () => {
  const waiting: StoreAnswer = {
    kind: 'known',
    entitlements: [{productId: YEARLY, status: 'pending', expiresAtMs: null, willRenew: null, verified: true}],
  };
  expect(reduce(waiting, pending(), NOW)).toEqual(pending());
});

it.each(['network', 'timeout', 'error', 'malformed', 'noStore', 'noLicenceKey', 'SERVICE_DISCONNECTED', ''])(
  'a store that could not be asked (%s) leaves a pending payment as it is',
  reason => {
    const last = pending();
    expect(reduce(cannotSay(reason), last, NOW)).toBe(last);
  },
);

// Law L3 is untouched: these two reasons change nothing for any other state, Pro or not.
it.each(HOLDS_NOTHING)('%s changes nothing for every state but pending', reason => {
  const others: EntitlementState[] = ['none', 'trial', 'subscribed', 'grace', 'onHold', 'expired', 'revoked'];
  for (const state of others) {
    const last: Entitlement = {
      ...NO_ENTITLEMENT,
      state,
      productId: YEARLY,
      endedAtMs: isPro(state) ? null : NOW - DAY,
    };
    expect(reduce(cannotSay(reason), last, NOW)).toBe(last);
  }
});

it('a subscriber whose payment for the other plan was waiting keeps Pro: the state was never pending', () => {
  const subscribed: Entitlement = {
    ...NO_ENTITLEMENT,
    state: 'subscribed',
    productId: 'zero_pro_monthly',
    willRenew: true,
  };
  for (const reason of HOLDS_NOTHING) {
    expect(reduce(cannotSay(reason), subscribed, NOW)).toBe(subscribed);
  }
});
