/**
 * B-32 (iOS sim 2026-12-14): at the default text size the zero Pro row's line was cut at two lines,
 * "Payment problem. Update your payment method in the store to k…". It says what to do, so it
 * wraps in full; the other rows keep the list's two-line rule.
 */
import React from 'react';
import {act, screen, waitFor} from '@testing-library/react-native';
import * as proData from '../../../../../src/data/services/proDataService';
import {ProSection} from '../../../../../src/features/settings/components/ProSection';
import {resetEntitlement, setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderWithTheme} from '../../../../harness/render';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/pro/billing', () => ({
  nativeBilling: require('../../../../harness/fakeBilling').createFakeBilling(),
}));
// The default text size (jest's own window reads 2×, which is large text and wraps everything).
const mockWindow = {width: 402, height: 874, scale: 3, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

beforeEach(() => {
  jest.spyOn(proData, 'countKeptProData').mockResolvedValue(0);
  jest.spyOn(proData, 'countKeptProDataByKind').mockResolvedValue([]);
});
afterEach(async () => {
  await act(async () => resetEntitlement());
  jest.restoreAllMocks();
});

it('a payment problem reads to the end on the zero Pro row, at the default text size', async () => {
  await act(async () => setEntitlement({state: 'grace', productId: 'zero_pro_yearly'}));
  await renderWithTheme(<ProSection exportData={async () => 'saved'} />);
  await waitFor(() => expect(screen.getByText('pro.statusGrace')).toBeTruthy());
  expect(screen.getByText('pro.statusGrace').props['numberOfLines']).toBeUndefined();
  // The rest of the list keeps its rule.
  expect(screen.getByText('pro.manageSubtitle').props['numberOfLines']).toBe(2);
});
