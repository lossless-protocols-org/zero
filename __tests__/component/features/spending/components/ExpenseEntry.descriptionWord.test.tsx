/**
 * N-36 (launch fix run, Wave 12): the expense form labels its free-text field
 * "Description" (transaction.descriptionLabel), so its length message names it
 * "Description", never "Note" (validation.fieldNote, the word the move and
 * rule forms use for their own field). One word per field (C24).
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCurrency} from '../../../../../src/store/slices/currencyDataSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {ExpenseEntry} from '../../../../../src/features/spending/components/ExpenseEntry';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {expenseDescriptionSchema} from '../../../../../src/i18n/validationSchema';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  const userId = await services.createUser('Ravi', '');
  await services.createCurrency('INR', '₹', 'Indian Rupee', userId);
  await services.createCategory('Tiffin', userId, 'pizza', '#111111', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCurrency());
  await store.dispatch(fetchCategories());
  // The form's own label, in English, as the user sees it.
  setMockTranslations({'transaction.descriptionLabel': 'Description'});
});

afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

it('a too-long description is named "Description" in its length message, as the field is labelled', async () => {
  await renderInApp(<ExpenseEntry />);
  await settle();
  await fireEvent.changeText(screen.getByPlaceholderText('transaction.descriptionPlaceholder'), 'x'.repeat(51));
  await settle();
  expect(screen.getByText(/can be up to 50 characters/).props['children']).toMatch(
    /^Description can be up to 50 characters/,
  );
  expect(screen.queryByText(/^Note can be up to/)).toBeNull();
});

it('the move and rule forms, whose field is labelled "Note", keep the word "Note"', () => {
  // Their CustomInput passes the label "Note"; with no label the rules' own word is "Note" too.
  expect(expenseDescriptionSchema.issues('x'.repeat(51), 'Note')[0]?.message).toMatch(/^Note can be up to 50/);
  expect(expenseDescriptionSchema.issues('x'.repeat(51))[0]?.message).toMatch(/^Note can be up to 50/);
});
