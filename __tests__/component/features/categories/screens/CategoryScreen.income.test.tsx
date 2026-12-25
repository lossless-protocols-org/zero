/**
 * A second income category (3.0, P9): the Income tab's add button is there
 * with Pro and opens the form for an income category; without Pro the tab
 * says one category is Free's and offers no add. The rule is the screen's,
 * not the service's (law L1).
 */
import React from 'react';
import {Platform} from 'react-native';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {CategoryScreen} from '../../../../../src/features/categories/screens/CategoryScreen';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderInApp} from '../../../../harness/render';
import en from '../../../../../src/i18n/locales/en.json';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('@shopify/flash-list', () => ({FlashList: () => null}));

afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.mocked(navigate).mockClear();
});

// F100 (manual-2026-12): iOS draws a tab as a button in a tab bar (RN gives `tab` no UIKit trait).
const TAB_ROLE = Platform.OS === 'ios' ? 'button' : 'tab';

const openIncomeTab = async () => {
  await renderInApp(<CategoryScreen />);
  // The tab is read with its count ("common.fieldValue" under the key-returning i18n mock): the second tab is Income.
  const [, income] = screen.getAllByRole(TAB_ROLE, {name: 'common.fieldValue'});
  await fireEvent.press(income!);
};

it('without Pro: no add on the Income tab, and the note says why', async () => {
  await openIncomeTab();
  expect(screen.getByText('categories.incomeFreeNote')).toBeTruthy();
  // Hidden (display: none), so not in what a person or a screen reader can reach.
  expect(screen.queryByLabelText('categories.addIncomeCategory')).toBeNull();
});

it('with Pro: the add opens the form for an income category, and the Free note is gone', async () => {
  await act(async () => setEntitlement({state: 'subscribed'}));
  await openIncomeTab();
  expect(screen.queryByText('categories.incomeFreeNote')).toBeNull();
  const add = screen.getByLabelText('categories.addIncomeCategory');
  expect(add).toBeVisible();
  await fireEvent.press(add);
  expect(navigate).toHaveBeenCalledWith('AddCategoryScreen', {kind: 'income'});
});

it('the Expense tab’s add is there in both tiers, for an expense category', async () => {
  await renderInApp(<CategoryScreen />);
  await fireEvent.press(screen.getByLabelText('categories.addCategory'));
  expect(navigate).toHaveBeenCalledWith('AddCategoryScreen', {});
});

/** C2 (design audit 2026-12): Free's note does not sell Pro (ZERO_3.0_PRO rule 6); it says what to do. */
it('C2: the Free note on the Income tab says nothing about Pro', () => {
  expect(en.categories.incomeFreeNote).not.toMatch(/Pro/);
  expect(en.categories.incomeFreeNote).toBe(
    'Money in goes into one category. Rename it to suit you: Salary, Business, anything.',
  );
});
