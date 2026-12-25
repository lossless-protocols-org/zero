/**
 * O6 (design audit 2026-12): the currency step opens with the device's
 * currency first and already picked, so most people only press Continue;
 * the rest follow A–Z by name. A device currency zero does not list is
 * ignored: nothing is picked and the list is A–Z.
 * Fix run F1, F10 (I-202): the second tap of a fast double tap on "Pick your categories"
 * landed on this step's Continue while it was still sliding in, and finished onboarding.
 */
import {act} from '@testing-library/react-native';
import {useChooseCurrency} from '../../../../../../src/features/onboarding/screens/ChooseCurrencyScreen/useChooseCurrency';
import {resetLocalizeMock, setMockCurrencies} from '../../../../../harness/mocks/localize';
import {renderHookInApp} from '../../../../../harness/render';
import {isOnboardedPreference} from '../../../../../../src/platform/onboarding';
import {store} from '../../../../../../src/store/store';
import {fetchUserData} from '../../../../../../src/store/slices/userIdSlice';
import {createUser} from '../../../../../harness/services';

jest.mock('react-i18next', () => require('../../../../../harness/mocks/reactI18next'));

/** The navigator's events this step listens to (the stack is not mounted here). */
const mockListeners = new Map<string, (event: {data: {closing: boolean}}) => void>();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    addListener: (name: string, listener: (event: {data: {closing: boolean}}) => void) => {
      mockListeners.set(name, listener);
      return () => mockListeners.delete(name);
    },
  }),
}));

beforeEach(() => {
  mockListeners.clear();
  isOnboardedPreference.set(false);
});

afterEach(() => resetLocalizeMock());

it('the device currency is first and picked; the rest are A–Z by name', async () => {
  setMockCurrencies(['JPY']);
  const {result} = await renderHookInApp(() => useChooseCurrency());
  expect(result.current.selectedCurrency?.code).toBe('JPY');
  const names = result.current.filteredCurrencies.map(c => c.name);
  expect(result.current.filteredCurrencies[0]?.code).toBe('JPY');
  const rest = names.slice(1);
  expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b)));
});

it('a search keeps that order', async () => {
  setMockCurrencies(['USD']);
  const {result} = await renderHookInApp(() => useChooseCurrency());
  await act(async () => result.current.handleSearch('dollar'));
  expect(result.current.filteredCurrencies[0]?.code).toBe('USD');
});

it('a device currency zero does not list picks nothing', async () => {
  setMockCurrencies(['XTS']);
  const {result} = await renderHookInApp(() => useChooseCurrency());
  expect(result.current.selectedCurrency).toBeNull();
  expect(result.current.filteredCurrencies[0]?.name).toBe('Afghan Afghani');
});

/** The user the name step made, loaded as the session: Continue saves their currency. */
const signedIn = async () => {
  await createUser('Alex', '');
  await store.dispatch(fetchUserData());
};

it('ignores a Continue tap that arrives before the screen has finished opening', async () => {
  await signedIn();
  setMockCurrencies(['USD']);
  const {result} = await renderHookInApp(() => useChooseCurrency());
  expect(result.current.selectedCurrency?.code).toBe('USD');

  await act(() => result.current.handleCurrencySubmit());
  expect(isOnboardedPreference.get()).toBe(false);

  await act(async () => mockListeners.get('transitionEnd')?.({data: {closing: false}}));
  await act(() => result.current.handleCurrencySubmit());
  expect(isOnboardedPreference.get()).toBe(true);
});

it('takes Continue anyway if the screen never reports that it has opened', async () => {
  await signedIn();
  jest.useFakeTimers({advanceTimers: true});
  try {
    setMockCurrencies(['USD']);
    const {result} = await renderHookInApp(() => useChooseCurrency());
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    jest.useRealTimers(); // the database write below runs on real timers
    await act(() => result.current.handleCurrencySubmit());
    expect(isOnboardedPreference.get()).toBe(true);
  } finally {
    jest.useRealTimers();
  }
});
