/** Account rules every layer shares (3.0): types read neutrally, names compared as backups compare them, lines and kinds by type. */
import {
  ACCOUNT_CLASSES,
  ACCOUNT_KIND_MAX,
  ACCOUNT_TYPES,
  accountKindKey,
  accountNameKey,
  canPayFrom,
  checkpointKindFor,
  classOf,
  cleanAccountKind,
  isListed,
  cleanAccountName,
  headingPresetOf,
  isOwedType,
  isPricedType,
  isValidAccountKind,
  marksOfType,
  personBalanceUnits,
  personPeriodOf,
  storedTypeOfMarks,
  isValidAccountName,
  positionLineOf,
  sideOf,
  storedTypeFor,
  toAccountType,
  toCheckpointKind,
} from '../../../src/domain/accounts';

it('reads unknown stored values neutrally', () => {
  expect(toAccountType('bank')).toBe('bank');
  expect(toAccountType('Savings')).toBe('other');
  expect(toCheckpointKind('revaluation')).toBe('revaluation');
  expect(toCheckpointKind('x')).toBe('adjustment');
});

it('two names that read the same are one name', () => {
  expect(accountNameKey(' HDFC ')).toBe(accountNameKey('hdfc'));
  expect(accountNameKey('HDFC')).not.toBe(accountNameKey('HDFC2'));
  expect(cleanAccountName('  Amex ')).toBe('Amex');
});

it('a name is something, and no longer than a backup row carries', () => {
  expect(isValidAccountName('   ')).toBe(false);
  expect(isValidAccountName('x'.repeat(200))).toBe(true);
  expect(isValidAccountName('x'.repeat(201))).toBe(false);
});

it('an investment’s gap is a revaluation, any other an adjustment; a card below zero is owed', () => {
  expect(checkpointKindFor('investment')).toBe('revaluation');
  expect(checkpointKindFor('card')).toBe('adjustment');
  expect(positionLineOf('card', -1)).toBe('youOwe');
  // Paid beyond nothing, the lender owes you: never money in hand (approved model A2).
  expect(positionLineOf('card', 0)).toBe('owedToYou');
  expect(positionLineOf('card', 300)).toBe('owedToYou');
  expect(positionLineOf('loan', -1)).toBe('youOwe');
  expect(positionLineOf('loan', 1)).toBe('owedToYou');
  expect(positionLineOf('bank', -1)).toBe('cashAndBank');
  expect(positionLineOf('investment', -1)).toBe('investments');
});

describe('held and owed (approved model A2)', () => {
  it('every stored type is one of four classes, and a class is held or owed', () => {
    expect(ACCOUNT_TYPES.map(type => [type, classOf(type)])).toEqual([
      ['cash', 'spend'],
      ['bank', 'spend'],
      ['card', 'card'],
      ['wallet', 'spend'],
      ['investment', 'save'],
      ['other', 'spend'],
      ['loan', 'loan'],
    ]);
    expect(ACCOUNT_CLASSES.map(sideOf)).toEqual(['held', 'held', 'owed', 'owed']);
    expect(isOwedType('loan')).toBe(true);
    expect(isOwedType('bank')).toBe(false);
  });

  it('an unknown stored type reads as other, which is money to spend', () => {
    expect(classOf(toAccountType('brokerage'))).toBe('spend');
    expect(toAccountType('loan')).toBe('loan');
  });

  it('an entry is paid from money to spend or a card, never a loan, savings, or a held account not paid with', () => {
    expect(ACCOUNT_TYPES.filter(canPayFrom)).toEqual(['cash', 'bank', 'card', 'wallet']);
  });

  it('the stored type follows the class and, for money to spend, the kind', () => {
    expect(storedTypeFor('card', 'Later')).toBe('card');
    expect(storedTypeFor('loan', '')).toBe('loan');
    expect(storedTypeFor('save', 'Gold')).toBe('investment');
    expect(storedTypeFor('spend', '')).toBe('bank');
    expect(storedTypeFor('spend', ' cash ')).toBe('cash');
    expect(storedTypeFor('spend', 'WALLET')).toBe('wallet');
    expect(storedTypeFor('spend', 'GCash')).toBe('bank');
  });

  it('a kind is one short label: cleaned, compared without case, bounded', () => {
    expect(cleanAccountKind('  Pay   later ')).toBe('Pay later');
    expect(accountKindKey('GOLD ')).toBe('gold');
    expect(isValidAccountKind('')).toBe(true);
    expect(isValidAccountKind('x'.repeat(ACCOUNT_KIND_MAX))).toBe(true);
    expect(isValidAccountKind('x'.repeat(ACCOUNT_KIND_MAX + 1))).toBe(false);
  });
});

describe('the one account form (build brief 2026-11-22)', () => {
  it('maps Held or Owed, priced and "I pay with this" to the stored types, with no new type', () => {
    expect(storedTypeOfMarks({side: 'held', priced: true, paysWith: false}, 'Funds')).toBe('investment');
    expect(storedTypeOfMarks({side: 'held', priced: false, paysWith: true}, 'Cash')).toBe('cash');
    expect(storedTypeOfMarks({side: 'held', priced: false, paysWith: true}, 'Bank')).toBe('bank');
    expect(storedTypeOfMarks({side: 'held', priced: false, paysWith: false}, 'Deposit')).toBe('other');
    expect(storedTypeOfMarks({side: 'owed', priced: false, paysWith: true}, 'Cards')).toBe('card');
    expect(storedTypeOfMarks({side: 'owed', priced: false, paysWith: false}, 'Friends')).toBe('loan');
    // Nothing owed is priced: the mark is not offered there, and is ignored if given.
    expect(storedTypeOfMarks({side: 'owed', priced: true, paysWith: false}, '')).toBe('loan');
  });

  it('reads every stored type back to the same marks', () => {
    for (const type of ACCOUNT_TYPES) {
      const marks = marksOfType(type);
      expect(storedTypeOfMarks(marks, type === 'wallet' ? 'Wallet' : type === 'cash' ? 'Cash' : 'Bank')).toBe(type);
    }
    expect(isPricedType('investment')).toBe(true);
    expect(isPricedType('other')).toBe(false);
  });

  it('lists an account with no heading of its own under its preset', () => {
    expect(ACCOUNT_TYPES.map(headingPresetOf)).toEqual(['cash', 'bank', 'cards', 'wallet', 'funds', 'other', 'loans']);
  });
});

describe('a person is an account (design §2.1 PersonBalance)', () => {
  const rows = [
    {units: 20_000, borrow: false, day: '2026-10-02'},
    {units: 8_000, borrow: true, day: '2026-11-04'},
    {units: 1_200, borrow: false, day: '2026-11-12'},
    {units: 500, borrow: false, day: '2026-12-01'},
  ];

  it('lendings less borrowings: above zero they owe you', () => {
    expect(personBalanceUnits(rows.slice(0, 3))).toBe(13_200);
  });

  it('a period is both ends and the moves between them, and later rows are left out', () => {
    expect(personPeriodOf(rows, '2026-10-31', '2026-11-21')).toEqual({start: 20_000, end: 13_200, moves: -6_800});
  });
});

describe('which accounts are listed (X23: moved here from the deleted AccountSections)', () => {
  it('lists every open account, and a closed one only while it still holds or owes money', () => {
    expect(isListed({active: true, balance: 0})).toBe(true);
    expect(isListed({active: false, balance: 120})).toBe(true);
    expect(isListed({active: false, balance: -40})).toBe(true);
    expect(isListed({active: false, balance: 0})).toBe(false);
  });
});
