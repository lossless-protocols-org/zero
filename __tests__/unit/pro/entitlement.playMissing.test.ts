/**
 * B-02 (launch fix run) changes only the words for a Google Play purchase
 * that is no longer returned. This pins that the decision itself is what it
 * was before that work: one known answer without the purchase still ends Pro,
 * as `expired`, for the monthly and the yearly plan alike, and records the
 * moment. (Since 2026-12-13 zero sells no one-time purchase: there is no
 * "revoked" lifetime owner to pin.)
 */
import {NO_ENTITLEMENT, reduce} from '../../../src/pro/entitlement';
import type {Entitlement, StoreAnswer} from '../../../src/pro/schema';

const NOW = Date.UTC(2027, 3, 10, 12);
// What PlayAnswer gives for an empty purchase list (contract scenario "play: nothing returned").
const PLAY_HOLDS_NOTHING: StoreAnswer = {kind: 'known', entitlements: []};

it.each(['zero_pro', 'zero_pro_yearly'])(
  'a subscriber to %s whom Play answers without the purchase: expired, ended now',
  productId => {
    const subscribed: Entitlement = {...NO_ENTITLEMENT, state: 'subscribed', productId, willRenew: true};
    expect(reduce(PLAY_HOLDS_NOTHING, subscribed, NOW)).toEqual({
      state: 'expired',
      productId,
      expiresAtMs: null,
      willRenew: null,
      endedAtMs: NOW,
    });
  },
);

it('the same answer again changes nothing more: one ending, one moment', () => {
  const owned: Entitlement = {...NO_ENTITLEMENT, state: 'subscribed', productId: 'zero_pro_yearly'};
  const ended = reduce(PLAY_HOLDS_NOTHING, owned, NOW);
  expect(reduce(PLAY_HOLDS_NOTHING, ended, NOW + 86_400_000)).toBe(ended);
});
