/**
 * The person form: a name and the heading they are listed under on Debts
 * (`debtors.type`, the owner's own word; design R20, §19 G6). The headings
 * in use come first, then Friends and Family; "New" takes a word of one's
 * own. Real store and LokiJS database.
 */
import React from 'react';
import {act, fireEvent, screen} from '@testing-library/react-native';
import {UpdateDebtorScreen} from '../../../../../src/features/money/screens/UpdateDebtorScreen';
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
import {handlerOf} from '../../../../harness/handlers';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
let mockParams: {debtorId: string} = {debtorId: ''};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
  useRoute: () => ({params: mockParams}),
}));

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
    // D8: a 2.8 person stored as 'Person' is shown under "People"; the stored word is kept (second case).
    'debtsTab.noHeading': 'People',
  });
});
afterEach(() => setMockTranslations({}));

const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

it('offers the headings in use, then Friends and Family, and saves the one chosen as the person’s type', async () => {
  await renderInApp(<DebtorEntry />);
  // In use first (Family, People), then Friends; Family is not offered twice.
  expect(screen.getAllByRole('radio', {name: 'Family'})).toHaveLength(1);
  expect(screen.getByRole('radio', {name: 'People'})).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText('accounts.personNamePlaceholder'), 'Yuva');
  await fireEvent.press(screen.getByRole('radio', {name: 'Friends'}));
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

// F152 (I-081): the person form's name says what Add person says, not an account example ("Car loan").
it('uses the Add person name placeholder', async () => {
  await renderInApp(<DebtorEntry />);
  expect(screen.getByPlaceholderText('accounts.personNamePlaceholder')).toBeTruthy();
  expect(screen.queryByPlaceholderText('debtor.namePlaceholder')).toBeNull();
});

// F153 (I-084): two taps on Update, before React re-renders and after the save lands, go back once.
it('goes back once on a double tap of Update', async () => {
  const old = (await getAllDebtorsByUserId(userId)).find(d => d.title === 'Old');
  if (!old) {
    throw new Error('seeded above');
  }
  jest.mocked(goBack).mockClear();
  mockParams = {debtorId: old.id};
  await renderInApp(<UpdateDebtorScreen />);
  await settle();
  const update = handlerOf<[]>(screen.getByText('common.update'), 'onPress');
  await act(async () => {
    update();
    update();
  });
  await settle();
  await fireEvent.press(screen.getByText('common.update'));
  await settle();
  expect(goBack).toHaveBeenCalledTimes(1);
});
