/**
 * The quick-add sheet's own root (Android's window over the home screen), on
 * the real store and LokiJS database.
 * Fix run F1, F12 (A-306): before onboarding the root started a session; with
 * no user row that recorded "Your profile couldn't be found" as a data error,
 * which the app then showed.
 */
import {render, screen, waitFor} from '@testing-library/react-native';
import {QuickAddRoot} from '../../../../../src/features/widgets/quickAdd/QuickAddRoot';
import {isOnboardedPreference} from '../../../../../src/platform/onboarding';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));

beforeEach(() => {
  store.dispatch(resetSession());
  isOnboardedPreference.set(false);
});

it('does not start a session before onboarding, so no data error is recorded', async () => {
  await render(<QuickAddRoot />);
  await screen.findByText('quickAdd.notReady');
  // Let any session the root started settle before reading what it recorded.
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(store.getState().dataError.byThunk).toEqual({});
  expect(store.getState().userId.userId).toBe('');
});

it('starts the session once onboarded', async () => {
  const {createUser, getAllUsers} =
    require('../../../../harness/services') as typeof import('../../../../harness/services');
  await createUser('Alex', '');
  const userId = (await getAllUsers())[0]?.id;
  isOnboardedPreference.set(true);
  await render(<QuickAddRoot />);
  await waitFor(() => expect(store.getState().userId.userId).toBe(String(userId)));
});
