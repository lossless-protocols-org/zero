/** The words the held-and-owed model shows: a class's one word, and the label an account's kind is shown under. */
import type {TFunction} from 'i18next';
import {
  CLASS_ICON,
  CLASS_LABEL,
  CLASS_MEANING,
  balanceWordOf,
  formatBalance,
  headingOf,
  kindLabelOf,
  pricedSentence,
  standingWords,
} from '../../../src/ui/accountWords';
import {ACCOUNT_CLASSES} from '../../../src/domain/accounts';

// The keys themselves stand in for the words: what is under test is which key is asked for.
const t = ((key: string) => key) as unknown as TFunction;

it('every class has its word, its meaning and its icon', () => {
  for (const accountClass of ACCOUNT_CLASSES) {
    expect(CLASS_LABEL[accountClass]).toMatch(/^accounts\.class/);
    expect(CLASS_MEANING[accountClass]).toMatch(/^accounts\.means/);
    expect(CLASS_ICON[accountClass]).not.toBe('');
  }
});

it('a kind is the user’s own word, else the word its stored type stands for, else none', () => {
  expect(kindLabelOf({type: 'bank', kind: '  Salary  '}, t)).toBe('Salary');
  expect(kindLabelOf({type: 'bank', kind: ''}, t)).toBe('accounts.typeBank');
  expect(kindLabelOf({type: 'cash', kind: ''}, t)).toBe('accounts.typeCash');
  expect(kindLabelOf({type: 'wallet', kind: ''}, t)).toBe('accounts.typeWallet');
  expect(kindLabelOf({type: 'card', kind: ''}, t)).toBe('accounts.kindCredit');
  expect(kindLabelOf({type: 'card', kind: 'Later'}, t)).toBe('Later');
  expect(kindLabelOf({type: 'loan', kind: ''}, t)).toBe('');
  expect(kindLabelOf({type: 'investment', kind: ''}, t)).toBe('');
  expect(kindLabelOf({type: 'other', kind: ''}, t)).toBe('');
});

it('a balance below zero reads with a minus sign', () => {
  const format = (n: number) => `₹${n}`;
  expect(formatBalance(format, -200)).toBe('−₹200');
  expect(formatBalance(format, 200)).toBe('₹200');
  expect(formatBalance(format, 0)).toBe('₹0');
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
    expect(standingWords(format, 'held', -5, fill)).toBe('−₹5');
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
