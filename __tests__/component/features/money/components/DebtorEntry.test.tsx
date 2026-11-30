/**
 * The person form: a name and the heading they are listed under on Debts
 * (`debtors.type`, the owner's own word; design R20, §19 G6). The headings
 * in use come first, then Friends and Family; "New" takes a word of one's
 * own. Real store and LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchDebtors} from '../../../../../src/store/slices/debtorDataSlice';
import {getAllDebtorsByUserId} from '../../../../../src/data/services/debtorService';
import {DebtorEntry} from '../../../../../src/features/money/components/DebtorEntry';
import {goBack} from '../../../../../src/platform/navigationUtils';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import * as services from '../../../../harness/services';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));

let userId = '';
beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('Ravi', '');
  await services.createDebtor('Baba', userId, 'user', 'Family', '#222222');
  await services.createDebtor('Old', userId, 'user', 'Person', '#222222');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchDebtors());
  setMockTranslations({
    'debtsTab.headFriends': 'Friends',
    'debtsTab.headFamily': 'Family',
    'defaultDebtAccounts.person': 'Person',
  });
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

it('offers the headings in use, then Friends and Family, and saves the one chosen as the person’s type', async () => {
  await renderInApp(<DebtorEntry />);
  // In use first (Family, Person), then Friends; Family is not offered twice.
  expect(screen.getAllByRole('button', {name: 'Family'})).toHaveLength(1);
  expect(screen.getByRole('button', {name: 'Person'})).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText('debtor.namePlaceholder'), 'Yuva');
  await fireEvent.press(screen.getByRole('button', {name: 'Friends'}));
  await fireEvent.press(screen.getByText('common.add'));
  await settle();
  const yuva = (await getAllDebtorsByUserId(userId)).find(d => d.title === 'Yuva');
  expect(yuva?.type).toBe('Friends');
  expect(goBack).toHaveBeenCalled();
});

it('editing keeps a stored word as it is stored, and takes a new heading of one’s own', async () => {
  const old = (await getAllDebtorsByUserId(userId)).find(d => d.title === 'Old');
  if (!old) {
    throw new Error('seeded above');
  }
  await renderInApp(<DebtorEntry editing={old} />);
  await fireEvent.press(screen.getByText('common.update'));
  await settle();
  expect((await services.getDebtorByDebtorId(old.id))?.type).toBe('Person');
  await screen.unmount();

  await renderInApp(<DebtorEntry editing={old} />);
  await fireEvent.press(screen.getByTestId('heading-new'));
  await fireEvent.changeText(screen.getByPlaceholderText('accounts.groupPlaceholder'), 'Work');
  await fireEvent.press(screen.getByText('common.update'));
  await settle();
  expect((await services.getDebtorByDebtorId(old.id))?.type).toBe('Work');
});
