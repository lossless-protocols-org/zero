/**
 * Check balance and Update value (boards a-count, a-value): what zero says
 * from the entries, what the owner counts at the end of a day, and the gap
 * in words, kept as Unexplained or, on a priced account, as value change
 * (thesis Rule 3); never added to Spent or Money in. The entries are never
 * changed. Real LokiJS database.
 * Design audit 2026-12: the count is an AmountInput (K1): signed on a held
 * account, on a keyboard with a minus; unsigned on a card or a loan, on the
 * decimal pad with Done. The priced-account footnote is gone (K2).
 */
import React from 'react';
import {act, fireEvent, screen, within} from '@testing-library/react-native';
import en from '../../../../../src/i18n/locales/en.json';
import {database} from '../../../../../src/data/database/database';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import * as accountService from '../../../../../src/data/services/accountService';
import {createAccount} from '../../../../../src/data/services/accountService';
import {shiftIsoDay, todayIsoDay} from '../../../../../src/domain/dates';
import {getAccountBalance, getAccountCounts} from '../../../../../src/data/services/netWorthService';
import {ReconcileScreen} from '../../../../../src/features/accounts/screens/ReconcileScreen';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {StorageService} from '../../../../../src/platform/storage';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {seedAccounts, type AccountsSeed} from '../../../../harness/accountsSeed';
import {renderInApp} from '../../../../harness/render';

let mockAccountId = '';
let mockCheckpointId: string | undefined;
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: {accountId: mockAccountId, checkpointId: mockCheckpointId}}),
}));

// The day "At the end of" is set to: a stand-in for the native wheel, which a test cannot turn.
let mockPickDay = '';
jest.mock('../../../../../src/ui/atoms/DatePicker', () => {
  const {Pressable, Text} = require('react-native');
  return {
    DatePicker: ({setCreatedAt}: {setCreatedAt: (value: string) => void}) => (
      <Pressable accessibilityRole="button" onPress={() => setCreatedAt(`${mockPickDay}T09:00:00`)}>
        <Text>Pick the day</Text>
      </Pressable>
    ),
  };
});

const ACCOUNTS_ENGLISH = Object.fromEntries(
  Object.entries(en.accounts).map(([key, text]) => [`accounts.${key}`, text]),
);

/** The count field, by what it is called on each kind of account. */
const COUNT_FIELD = new RegExp(`^(${en.accounts.whatYouCount}|${en.accounts.checkOwes}|${en.accounts.worthNow})$`);

let seed: AccountsSeed;
beforeEach(async () => {
  seed = await seedAccounts(); // HDFC 5,000, Amex owing 1,500, Index fund 9,000
  jest.mocked(goBack).mockClear();
  setMockTranslations(ACCOUNTS_ENGLISH);
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async (accountId: string, checkpointId?: string) => {
  mockAccountId = accountId;
  mockCheckpointId = checkpointId;
  await renderInApp(<ReconcileScreen />);
  await settle();
  await settle();
};
const count = async (typed: string) => {
  await fireEvent.changeText(screen.getByLabelText(COUNT_FIELD), typed);
  await settle();
};
const checkpoints = async () =>
  (await database.get('checkpoints').query().unsafeFetchRaw()) as Array<Record<string, unknown>>;

it('says what zero says before anything is typed; a count below it is kept as Unexplained', async () => {
  await show(seed.bank);
  expect(screen.getByText('Check balance')).toBeTruthy();
  expect(screen.getByText('Never checked')).toBeTruthy();
  expect(screen.getByText('zero says, from your entries')).toBeTruthy();
  expect(screen.getByText('₹5,000')).toBeTruthy();
  expect(screen.getByRole('button', {name: 'Save'})).toBeDisabled();
  await count('4862');
  const gap = screen.getByTestId('count-gap');
  expect(within(gap).getByText('₹138 less than the record')).toBeTruthy();
  // P5-K1: what zero says and what you count, as two aligned figure lines.
  expect(within(gap).getByText('You count')).toBeTruthy();
  expect(within(gap).getByText('₹4,862')).toBeTruthy();
  // P5-K1: the box shows the short line; the whole sentence is what a screen reader says.
  expect(within(gap).getByText(/^Kept as a check gap of −\u2060₹138, /)).toBeTruthy();
  expect(
    within(gap).getByLabelText(
      /zero keeps it as a check gap of −\u2060₹138, dated .*\. It is not added to Spent, and your balance becomes ₹4,862\.$/,
    ),
  ).toBeTruthy();
  // B5 §6: the hint sits under the box and teaches for the first three views.
  // B108: made today, so an entry added now and dated today counts after it: only an earlier date closes the gap.
  expect(
    screen.getByText(/^Remember what it was\? Add it as a transaction dated before .* counts after this check/),
  ).toBeTruthy();
  // K2: the priced-account footnote is gone; a bank is never priced, so it said nothing here.
  expect(screen.queryByText(/^On a priced account/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  expect(await checkpoints()).toEqual([
    expect.objectContaining({account_id: seed.bank, balance: 4862, gap: -138, kind: 'adjustment'}),
  ]);
  expect(goBack).toHaveBeenCalled();
});

it('a count that matches says so', async () => {
  await show(seed.bank);
  await count('5000');
  expect(within(screen.getByTestId('count-gap')).getByText('It matches the record')).toBeTruthy();
});

it('a priced account is Update value, and its gap is value change, not Money in', async () => {
  await show(seed.fund);
  expect(screen.getByText('Update value')).toBeTruthy();
  expect(screen.getByText('Priced · never checked')).toBeTruthy();
  expect(screen.getByText('zero says, from your last value and entries since')).toBeTruthy();
  expect(screen.getByText('What it is worth now')).toBeTruthy();
  await count('9095');
  const gap = screen.getByTestId('count-gap');
  expect(within(gap).getByText('₹95 more than the record')).toBeTruthy();
  expect(
    within(gap).getByText(
      /^zero keeps it as value change \+\u2060₹95, dated .*\. It is not Money in\. Net worth rises by ₹95\.$/,
    ),
  ).toBeTruthy();
  expect(screen.getByText(/^Bought or sold units\?/)).toBeTruthy();
  expect(screen.queryByText(/^On a priced account/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  expect(await checkpoints()).toEqual([expect.objectContaining({gap: 95, kind: 'revaluation'})]);
});

it('a card takes what is owed as the statement prints it: no minus sign to type', async () => {
  await show(seed.card);
  expect(screen.getByText('Check what you owe')).toBeTruthy();
  expect(screen.getByText('You owe ₹1,500')).toBeTruthy();
  await count('1800');
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  // Stored as the card's balance: below zero, 300 further than the entries give.
  expect(await checkpoints()).toEqual([expect.objectContaining({account_id: seed.card, balance: -1800, gap: -300})]);
});

// F118: Amex owes ₹1,500 by its entries; the statement says ₹1,800. That is owing ₹300 more, and the
// card's own screen shows the gap after saving in owed terms, as +₹300 (held: −300, turned round).
it('on a card, describes owing more than the record as more, with the same gap sign the card shows after saving', async () => {
  await show(seed.card);
  await count('1800');
  const gap = screen.getByTestId('count-gap');
  expect(within(gap).getByText('₹300 more than the record')).toBeTruthy();
  expect(within(gap).getByText(/^Kept as a check gap of \+\u2060₹300, /)).toBeTruthy();
  // The full sentence a screen reader hears says it in owed terms too: no held balance below zero.
  const said = screen.getByLabelText(/^₹300 more than the record /).props['accessibilityLabel'] as string;
  expect(said).toBe(
    '₹300 more than the record zero keeps it as a check gap of +\u2060₹300, dated ' +
      said.split('dated ')[1]?.split('.')[0] +
      '. It is not added to Spent, and you owe ₹1,800.',
  );
  await count('1400');
  expect(within(gap).getByText('₹100 less than the record')).toBeTruthy();
  expect(screen.getByLabelText(/^₹100 less than the record /).props['accessibilityLabel']).toMatch(
    /It is not added to Money in, and you owe ₹1,400\.$/,
  );
  expect(within(gap).getByText(/^Kept as a check gap of −\u2060₹100, /)).toBeTruthy();
});

// F151: HDFC 5,000 from the start, checked again at 5,000 two days ago. A check of ₹4,800 five days
// ago keeps a −₹200 gap on its own day, but the later check still stands, so today's balance stays
// ₹5,000: the words must say so, not "your balance becomes ₹4,800".
it('a past-day check before a later check says the later balance still stands', async () => {
  const later = shiftIsoDay(todayIsoDay(), -2);
  mockPickDay = shiftIsoDay(todayIsoDay(), -5);
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 5000, date: later, note: ''});
  await show(seed.bank);
  await fireEvent.press(screen.getByText('Pick the day'));
  await settle();
  await count('4800');
  const said = screen.getByLabelText(/^₹200 less than the record /).props['accessibilityLabel'] as string;
  expect(said).toMatch(/still stands, so your balance now does not change\.$/);
  expect(said).not.toMatch(/your balance becomes/);
});

// F149: the hint folds after three views of the screen, and a view is a visit, not a keystroke. Typing
// a count that matches, then one that does not, and back again, is one visit.
it('counts the gap hint once per visit, not per keystroke', async () => {
  const key = 'hint_seen_accounts.gapHint';
  StorageService.removeItemSync(key);
  await show(seed.bank);
  await count('4900');
  await count('5000');
  await count('4900');
  await count('5000');
  await count('4800');
  expect(screen.getByText(/^Remember what it was\?/)).toBeTruthy();
  expect(StorageService.getNumber(key)).toBe(1);
});

it('a count that becomes the starting count says so, and keeps nothing as Unexplained (audit M3)', async () => {
  const savings = await createAccount(seed.userId, {
    name: 'Savings',
    type: 'bank',
    openingBalance: 5000,
    openingDate: todayIsoDay(),
    icon: 'landmark',
    color: '#224466',
  });
  await show(savings);
  await count('4800');
  const gap = screen.getByTestId('count-gap');
  expect(within(gap).getByText('₹200 less than the record')).toBeTruthy();
  expect(within(gap).getByText(/^This becomes the starting count\. .*your balance becomes ₹4,800\./)).toBeTruthy();
  expect(within(gap).queryByText(/check gap of −/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  expect(await checkpoints()).toEqual([expect.objectContaining({account_id: savings, balance: 4800, gap: 0})]);
});

// iOS walk 2026-11-29 (IOS-4), the walk's own figures: QA Savings has ₹10,000 as of a day, and a
// count of ₹9,500 is dated five days before it. By hand: no entries, so the record says ₹10,000 on
// the earlier day, the count is ₹500 less. It becomes the starting count (no gap of its own); the
// "as of" count still stands, so today's balance stays ₹10,000, and that count now finds
// 10,000 − 9,500 = +₹500 Unexplained. The sentence must say that, not "your balance becomes ₹9,500".
it('a count dated before the "as of" day says the "as of" balance still stands, and where the gap goes (IOS-4)', async () => {
  const asOf = shiftIsoDay(todayIsoDay(), -2);
  const savings = await createAccount(seed.userId, {
    name: 'QA Savings',
    type: 'bank',
    openingBalance: 10000,
    openingDate: asOf,
    icon: 'landmark',
    color: '#224466',
  });
  await show(savings);
  mockPickDay = shiftIsoDay(asOf, -5);
  await fireEvent.press(screen.getByRole('button', {name: 'Pick the day'}));
  await settle();
  await count('9500');
  const gap = screen.getByTestId('count-gap');
  expect(within(gap).getByText('₹500 less than the record')).toBeTruthy();
  const kept = within(gap).getByText(/^This becomes the starting count/);
  expect(kept.props['children']).toMatch(/still stands/);
  expect(kept.props['children']).toMatch(/does not change/);
  expect(kept.props['children']).toMatch(/\+\u2060₹500 as a check gap/);
  expect(kept.props['children']).not.toMatch(/becomes ₹9,500/);
  await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
  await settle();
  // What was said is what was saved.
  expect(await checkpoints()).toEqual([
    expect.objectContaining({account_id: savings, balance: 9500, gap: 0, date: mockPickDay}),
  ]);
  expect((await getAccountBalance(seed.userId, savings, todayIsoDay())).balance).toBe(10000);
  expect((await getAccountCounts(seed.userId, savings)).map(c => [c.date, c.gap])).toEqual([
    [mockPickDay, 0],
    [asOf, 500],
  ]);
});

it('opened on a check (A1): its count is filled in, saved over it, and "Remove this check" is at the foot', async () => {
  const {id} = await acceptCheckpoint(seed.userId, {
    accountId: seed.bank,
    balance: 5100,
    date: todayIsoDay(),
    note: '',
  });
  await show(seed.bank, id);
  expect(screen.getByDisplayValue('5,100')).toBeTruthy(); // grouped until focused (AmountInput, K1)
  expect(screen.getByRole('button', {name: en.accounts.removeThisCheck})).toBeTruthy();
  await count('5000');
  await fireEvent.press(screen.getByRole('button', {name: en.accounts.saveWord}));
  await settle();
  const rows = await checkpoints();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({id, balance: 5000, gap: 0});
  await show(seed.bank);
  expect(screen.queryByRole('button', {name: en.accounts.removeThisCheck})).toBeNull();
});

describe('the count field (K1, K2)', () => {
  it('a bank takes a balance below zero, on a keyboard with a minus, with no priced footnote', async () => {
    await show(seed.bank);
    const field = screen.getByLabelText(en.accounts.whatYouCount);
    expect(field.props['keyboardType']).toBe('numbers-and-punctuation'); // jest runs as iOS
    expect(screen.getByTestId('count-balance-box')).toBeTruthy();
    expect(screen.queryByText(/^On a priced account/)).toBeNull();
    expect(screen.queryByLabelText(/^On a priced account/)).toBeNull();
    await count('-250');
    await fireEvent.press(screen.getByRole('button', {name: 'Save'}));
    await settle();
    expect(await checkpoints()).toEqual([expect.objectContaining({account_id: seed.bank, balance: -250})]);
  });

  it('a card takes what is owed on the decimal pad, and says nothing about priced accounts', async () => {
    await show(seed.card);
    expect(screen.getByLabelText(en.accounts.checkOwes).props['keyboardType']).toBe('decimal-pad');
    expect(screen.getByTestId('count-balance-box')).toBeTruthy();
    expect(screen.queryByText(/^On a priced account/)).toBeNull();
  });

  // F119: the field focuses itself when it mounts, and Android keeps the keyboard chosen then. Before
  // the account had loaded, a card's field mounted as signed and opened the keyboard with a minus.
  it('opens the amount on a card with the unsigned decimal keyboard from the first render', async () => {
    mockAccountId = seed.card;
    mockCheckpointId = undefined;
    // The account read is held back, so the screen's first render is the one before it lands.
    const card = await accountService.getAccountById(seed.card);
    let land: () => void = () => undefined;
    const read = jest
      .spyOn(accountService, 'getAccountById')
      .mockImplementationOnce(() => new Promise(resolve => (land = () => resolve(card))));
    await renderInApp(<ReconcileScreen />);
    const first = screen.queryByLabelText(COUNT_FIELD);
    expect(first === null || first.props['keyboardType'] === 'decimal-pad').toBe(true);
    await act(async () => land());
    read.mockRestore();
    await settle();
    await settle();
    const field = screen.getByLabelText(en.accounts.checkOwes);
    expect(field.props['keyboardType']).toBe('decimal-pad');
    expect(field.props['autoFocus']).toBe(true);
  });
});

describe('audit 2026-12-24', () => {
  it('B108: a check for an earlier day keeps the "on or before" hint, which is true for it', async () => {
    StorageService.removeItemSync('hint_seen_accounts.gapHint'); // shown in full for the first views only
    mockPickDay = shiftIsoDay(todayIsoDay(), -3);
    await show(seed.bank);
    await fireEvent.press(screen.getByText('Pick the day'));
    await settle();
    await count('4800');
    expect(screen.getByText(/^Remember what it was\? Add it as a transaction dated on or before /)).toBeTruthy();
  });

  it('B107: an older check edited onto a day with a newer check says that one still stands', async () => {
    const older = await acceptCheckpoint(seed.userId, {
      accountId: seed.bank,
      balance: 4900,
      date: shiftIsoDay(todayIsoDay(), -4),
      note: '',
    });
    await new Promise(resolve => setTimeout(resolve, 5));
    await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4400, date: todayIsoDay(), note: ''});
    mockPickDay = todayIsoDay();
    await show(seed.bank, older.id);
    await fireEvent.press(screen.getByText('Pick the day'));
    await settle();
    await count('4600');
    const gap = screen.getByTestId('count-gap');
    expect(within(gap).getByText(en.accounts.countSetAside)).toBeTruthy();
    expect(within(gap).getByText(/still stands, so saving this one does not change your balance\./)).toBeTruthy();
    expect(within(gap).queryByText(/your balance becomes/)).toBeNull();
  });

  it('B162: a count over the limit is said under the field and Save is off', async () => {
    await show(seed.bank);
    await count('100000000001');
    expect(screen.getByText(/cannot exceed/)).toBeTruthy();
    expect(screen.getByRole('button', {name: 'Save'})).toBeDisabled();
  });

  it('B161: a card check in credit opens on a keyboard with a minus, showing the count it holds', async () => {
    const {id} = await acceptCheckpoint(seed.userId, {
      accountId: seed.card,
      balance: 300,
      date: todayIsoDay(),
      note: '',
    });
    await show(seed.card, id);
    const field = screen.getByLabelText(en.accounts.checkOwes);
    expect(field.props['keyboardType']).toBe('numbers-and-punctuation');
    expect(screen.getByDisplayValue('\u2212300')).toBeTruthy();
  });
});
