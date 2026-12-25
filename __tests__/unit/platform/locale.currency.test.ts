/**
 * O6 (design audit 2026-12): the currency the device is set to, read from the
 * OS (react-native-localize) so onboarding can put it first. A local read
 * that sends nothing anywhere; a failed native call is logged and gives none.
 */
import * as errorLog from '../../../src/platform/errorLog';
import {getDeviceCurrencyCode} from '../../../src/platform/locale';
import {resetLocalizeMock, setMockCurrencies} from '../../harness/mocks/localize';

afterEach(() => {
  resetLocalizeMock();
  jest.restoreAllMocks();
});

it('is the first currency the OS lists', () => {
  setMockCurrencies(['JPY', 'USD']);
  expect(getDeviceCurrencyCode()).toBe('JPY');
});

it('is null when the OS lists none', () => {
  setMockCurrencies([]);
  expect(getDeviceCurrencyCode()).toBeNull();
});

it('is null, and logged, when the native call throws', () => {
  const log = jest.spyOn(errorLog, 'appendErrorLog').mockImplementation(() => undefined);
  setMockCurrencies(() => {
    throw new Error('no native module');
  });
  expect(getDeviceCurrencyCode()).toBeNull();
  expect(log).toHaveBeenCalledTimes(1);
});
