/**
 * B-01 (launch fix run), on the upgrade sheet: after a payment that was
 * "still clearing" is no longer held by the App Store, the price cards are
 * drawn again, so the person can buy. Here the entitlement store and the
 * decision are the real ones (the main sheet suite scripts them); only the
 * store's answers are scripted.
 */
import React from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {UpgradeSheet} from '../../../../../src/features/pro/sheets/UpgradeSheet';
import {nativeBilling} from '../../../../../src/pro/billing';
import {getEntitlement, refreshEntitlement} from '../../../../../src/pro/entitlementStore';
import type {StoreProduct} from '../../../../../src/pro/schema';
import {dialogsSaid, resetDialogs} from '../../../../harness/mocks/dialogs';
import {fakeRecord, type FakeBilling} from '../../../../harness/fakeBilling';
import {renderInApp} from '../../../../harness/render';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/ui/molecules/CustomBottomSheet', () => require('../../../../harness/mocks/bottomSheet'));
jest.mock('../../../../../src/ui/context/DialogContext', () =>
  require('../../../../harness/mocks/dialogs').dialogContextMock(),
);
jest.mock('../../../../../src/pro/billing', () => ({
  nativeBilling: require('../../../../harness/fakeBilling').createFakeBilling(),
}));

// The store of this suite: the fake the mock above put in place of the native one.
const billing = nativeBilling as FakeBilling;

const product = (id: string, more: Partial<StoreProduct> = {}): StoreProduct => ({
  id,
  displayPrice: '$1',
  currencyCode: 'USD',
  priceMicros: null,
  period: 'month',
  trialDays: null,
  offerToken: null,
  ...more,
});

const ask = async () => {
  await act(async () => {
    await refreshEntitlement(billing);
  });
};
const open = async () => {
  await renderInApp(<UpgradeSheet sheetId="upgrade-sheet" />);
  await waitFor(() => expect(screen.queryByLabelText('pro.loading')).toBeNull());
};
const cardsDrawn = () => ({
  monthly: screen.queryByText('pro.monthly') !== null,
  yearly: screen.queryByText('pro.yearly') !== null,
  clearing: screen.queryByText('pro.pending') !== null,
});

beforeEach(async () => {
  billing.products = [product('zero_pro_monthly', {period: 'month'}), product('zero_pro_yearly', {period: 'year'})];
  jest.spyOn(SheetManager, 'hide').mockResolvedValue(undefined);
  // Ask to Buy: the purchase returned "pending", and the store reports it waiting for this run.
  billing.owns(fakeRecord('zero_pro_yearly', 'pending'));
  await ask();
  expect(getEntitlement().state).toBe('pending');
});
afterEach(async () => {
  billing.owns();
  await ask();
  resetDialogs();
  jest.restoreAllMocks();
});

it('while the store still reports the purchase waiting, the sheet says so and draws no price', async () => {
  await open();
  expect(cardsDrawn()).toEqual({monthly: false, yearly: false, clearing: true});
});

it("on a later run where the App Store holds nothing of zero's, the price cards are drawn again", async () => {
  // The app was restarted: the waiting purchase is gone from the store's answer (declined, or never answered).
  billing.cannotSay('noTransactions');
  await ask();
  expect(getEntitlement().state).toBe('none');
  await open();
  expect(cardsDrawn()).toEqual({monthly: true, yearly: true, clearing: false});
});

it('Restore purchases on that later run does the same, and says no purchase was found', async () => {
  // The store's cache cannot be asked just now, so the sheet opens still saying "clearing".
  billing.cannotSay('network');
  await ask();
  await open();
  expect(cardsDrawn()).toEqual({monthly: false, yearly: false, clearing: true});
  // The restore syncs with the App Store, which holds no purchase on this Apple Account.
  billing.cannotSay('noPurchases');
  await fireEvent.press(screen.getByRole('button', {name: 'pro.restore'}));
  await waitFor(() => expect(dialogsSaid()).toEqual(['info: pro.nothingToRestore']));
  await waitFor(() => expect(cardsDrawn()).toEqual({monthly: true, yearly: true, clearing: false}));
});

it('a store that merely cannot be reached leaves the sheet as it is', async () => {
  billing.cannotSay('network');
  await ask();
  await open();
  expect(cardsDrawn()).toEqual({monthly: false, yearly: false, clearing: true});
});
