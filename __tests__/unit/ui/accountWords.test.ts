/** The words the held-and-owed model shows: a class's one word, and the label an account's kind is shown under. */
import type {TFunction} from 'i18next';
import {
  balanceWordOf,
  formatBalance,
  headingOf,
  pricedSentence,
  signedAmount,
  standingWords,
  toneOf,
} from '../../../src/ui/accountWords';

// The keys themselves stand in for the words: what is under test is which key is asked for.
const t = ((key: string) => key) as unknown as TFunction;

it('a balance below zero reads with a minus sign', () => {
  const format = (n: number) => `₹${n}`;
  expect(formatBalance(format, -200)).toBe('−\u2060₹200');
  expect(formatBalance(format, 200)).toBe('₹200');
  expect(formatBalance(format, 0)).toBe('₹0');
});

// B15 part 1 (F89, A-097, I-108): the sign is chosen after rounding, so −0.40 yen is "¥0", never "−¥0".
it('prints no sign for a balance that rounds to zero in the currency', () => {
  const yen = (n: number) => `¥${Math.round(n) === 0 ? 0 : Math.round(n)}`;
  expect(formatBalance(yen, -0.4)).toBe('¥0');
  expect(signedAmount(yen, -0.4)).toBe('¥0');
  expect(signedAmount(yen, 0.4)).toBe('¥0');
  expect(formatBalance(yen, -0.6)).toBe('−\u2060¥1');
  expect(signedAmount(yen, 0.6)).toBe('+\u2060¥1');
});

// NEW-16 (design audit 2026-12): the one signed-amount helper; the accounts and reports twins are gone.
it('a change shows its direction: a plus before a rise, a minus sign before a fall, nothing before zero', () => {
  const format = (n: number) => `₹${n}`;
  expect(signedAmount(format, 2400)).toBe('+\u2060₹2400');
  expect(signedAmount(format, 289)).toBe('+\u2060₹289');
  expect(signedAmount(format, -300)).toBe('−\u2060₹300');
  expect(signedAmount(format, 0)).toBe('₹0');
  expect(signedAmount(format, -0)).toBe('₹0');
});

describe('the Money and Debts words (build brief 2026-11-22)', () => {
  const fill = ((key: string, options: Record<string, string> = {}) =>
    [key, ...Object.values(options)].join('|')) as unknown as TFunction;
  const format = (n: number) => `₹${n}`;

  it('a heading is the owner’s word, else its stored type’s preset', () => {
    expect(headingOf({type: 'bank', kind: ' Salary '}, t)).toBe('Salary');
    expect(headingOf({type: 'investment', kind: ''}, t)).toBe('accounts.kindFunds');
    expect(headingOf({type: 'card', kind: ''}, t)).toBe('accounts.headCards');
    expect(headingOf({type: 'loan', kind: ''}, t)).toBe('accounts.headLoans');
    expect(headingOf({type: 'other', kind: ''}, t)).toBe('accounts.headOther');
  });

  it('a balance is said with its word on the owed side', () => {
    expect(balanceWordOf('held', -5)).toBe('balance');
    expect(balanceWordOf('owed', -5)).toBe('youOwe');
    expect(balanceWordOf('owed', 5)).toBe('owesYou');
    expect(standingWords(format, 'owed', -3180, fill)).toBe('accounts.youOweLower|₹3180');
    expect(standingWords(format, 'owed', 14_000, fill)).toBe('accounts.owesYouLower|₹14000');
    expect(standingWords(format, 'held', -5, fill)).toBe('−\u2060₹5');
  });

  it('S7: one sentence per day the priced accounts were last counted', () => {
    const shown = (day: string) => day.slice(5);
    expect(pricedSentence([], 'short', fill, shown)).toBe('');
    expect(
      pricedSentence(
        [
          {name: 'Mutual funds', anchorDate: '2026-11-01', entriesSince: false},
          {name: 'Fixed deposit', anchorDate: '2026-11-01', entriesSince: false},
          {name: 'Gold', anchorDate: null, entriesSince: false},
        ],
        'short',
        fill,
        shown,
      ),
    ).toBe('accounts.pricedChecked|Mutual funds, Fixed deposit|11-01 accounts.pricedNever|Gold');
    // S7 on Money ('short') says when entries follow the count, as Net worth does (MON-2).
    expect(
      pricedSentence(
        [
          {name: 'Mutual funds', anchorDate: '2026-11-01', entriesSince: false},
          {name: 'Gold', anchorDate: '2026-11-01', entriesSince: true},
        ],
        'short',
        fill,
        shown,
      ),
    ).toBe('accounts.pricedChecked|Mutual funds|11-01 accounts.pricedCheckedMoved|Gold|11-01');
    expect(
      pricedSentence(
        [
          {name: 'Mutual funds', anchorDate: '2026-11-01', entriesSince: false},
          {name: 'Fixed deposit', anchorDate: '2026-11-01', entriesSince: true},
        ],
        'long',
        fill,
        shown,
      ),
    ).toBe('accounts.pricedCheckedQuiet|Mutual funds|11-01 accounts.pricedCheckedMoved|Fixed deposit|11-01');
  });
});

// X20 (design audit 2026-12): one tone rule — `owed` below zero, `positive` above, neutral (undefined) at zero
// and −0. Phase 2 (B1 spec C) names the roles, not the hues.
describe('toneOf', () => {
  const colors = {owed: 'red', positive: 'green'};
  it('is red below zero', () => expect(toneOf(-5, colors)).toBe('red'));
  it('is neutral at zero', () => expect(toneOf(0, colors)).toBeUndefined());
  it('is neutral at −0', () => expect(toneOf(-0, colors)).toBeUndefined());
  it('is green above zero', () => expect(toneOf(5, colors)).toBe('green'));
});
