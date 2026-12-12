/**
 * The account picker (CU3, NEW-3): with `groups` it lists the accounts under
 * the Money and Debts tabs' own headings, each with today's balance at its
 * end, inside the sheet's ScrollView so the last account can be reached;
 * without them it is the flat list every older caller still gets.
 */
import React from 'react';
import {fireEvent, screen} from '@testing-library/react-native';
import type {TFunction} from 'i18next';
import {SheetManager} from 'react-native-actions-sheet';
import {AccountPickerSheet} from '../../../../src/ui/sheets/AccountPickerSheet';
import {accountPickerGroups, pickerGroupsOf} from '../../../../src/ui/accountPickerGroups';
import {getAccounts} from '../../../../src/data/services/accountService';
import {seedAccounts} from '../../../harness/accountsSeed';
import type {AccountSummary} from '../../../../src/data/services/accountService';

// The headings' words are not what is checked here: each key stands for itself.
const i18nT = ((key: string) => key) as unknown as TFunction; // a TFunction that returns the key, as the mock does
import {renderInApp} from '../../../harness/render';

jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));
jest.mock('../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../harness/mocks/bottomSheet'));

beforeEach(() => jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined));
afterEach(() => jest.restoreAllMocks());

const account = (id: string, name: string, type: AccountSummary['type'], kind = ''): AccountSummary => ({
  id,
  name,
  type,
  kind,
  isDefault: false,
  active: true,
  icon: 'wallet',
  color: '',
});
const ACCOUNTS = [
  account('hdfc', 'HDFC', 'bank'),
  account('amex', 'Amex', 'card'),
  account('cash', 'Pocket', 'cash'),
  account('sbi', 'SBI', 'bank'),
  account('fund', 'Index fund', 'investment'),
];

it('groups held headings first, then owed, each account with its balance; a tap picks and closes', async () => {
  const onSelect = jest.fn();
  await renderInApp(
    <AccountPickerSheet
      sheetId="account-picker-sheet"
      payload={{
        accounts: ACCOUNTS,
        selectedId: 'hdfc',
        onSelect,
        groups: pickerGroupsOf(
          ACCOUNTS.map(a => ({
            id: a.id,
            side: a.type === 'card' ? 'owed' : 'held',
            heading:
              a.type === 'card' ? 'Cards' : a.type === 'investment' ? 'Funds' : a.type === 'cash' ? 'Cash' : 'Bank',
          })),
        ),
        balances: new Map([
          ['hdfc', 5000],
          ['amex', -1500],
          ['cash', 0],
          ['sbi', 250.5],
          ['fund', 9000],
        ]),
      }}
    />,
  );
  // Headings in first-seen order on each side, held before owed; rows under their heading.
  const texts = screen
    .getAllByText(/^(Bank|Cash|Funds|Cards|HDFC|SBI|Pocket|Amex|Index fund)$/)
    .map(n => n.props['children']);
  expect(texts).toEqual(['Bank', 'HDFC', 'SBI', 'Cash', 'Pocket', 'Funds', 'Index fund', 'Cards', 'Amex']);
  expect(screen.getByRole('radio', {name: 'HDFC, 5,000', checked: true})).toBeTruthy();
  expect(screen.getByRole('radio', {name: 'Amex, −\u20601,500'})).toBeTruthy();
  expect(screen.getByRole('radio', {name: 'SBI, 250.50'})).toBeTruthy();
  expect(screen.getByTestId('account-picker-scroll')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', {name: 'Amex, −\u20601,500'}));
  expect(onSelect).toHaveBeenCalledWith('amex');
  expect(SheetManager.hide).toHaveBeenCalled();
});

it('with no groups it is the flat list, the "no account" row first, and still scrolls', async () => {
  await renderInApp(
    <AccountPickerSheet
      sheetId="account-picker-sheet"
      payload={{accounts: ACCOUNTS.slice(0, 2), selectedId: '', onSelect: jest.fn(), noneLabel: 'No account'}}
    />,
  );
  expect(screen.getAllByRole('radio').map(r => r.props['accessibilityLabel'])).toEqual(['No account', 'HDFC', 'Amex']);
  expect(screen.getByTestId('account-picker-scroll')).toBeTruthy();
});

it('an account in no group is still listed, after the groups', async () => {
  await renderInApp(
    <AccountPickerSheet
      sheetId="account-picker-sheet"
      payload={{
        accounts: ACCOUNTS.slice(0, 2),
        onSelect: jest.fn(),
        groups: [{label: 'Bank', ids: ['hdfc']}],
      }}
    />,
  );
  expect(screen.getAllByRole('radio').map(r => r.props['accessibilityLabel'])).toEqual(['HDFC', 'Amex']);
});

it('grouped with no balances of its own, it reads today’s when it opens', async () => {
  const seed = await seedAccounts(); // Cash 0, HDFC 5,000, Amex owing 1,500, Index fund 9,000
  const accounts = (await getAccounts(seed.userId)).filter(a => a.active);
  await renderInApp(
    <AccountPickerSheet
      sheetId="account-picker-sheet"
      payload={{accounts, onSelect: jest.fn(), groups: accountPickerGroups(accounts, i18nT)}}
    />,
  );
  expect(await screen.findByRole('radio', {name: 'HDFC, ₹5,000'})).toBeTruthy();
  expect(screen.getByRole('radio', {name: 'Amex, −\u2060₹1,500'})).toBeTruthy();
});
