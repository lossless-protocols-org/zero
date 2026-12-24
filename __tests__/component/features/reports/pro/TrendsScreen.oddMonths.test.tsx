/**
 * Trends on months that are not ordinary (audit 2026-12-24). Real LokiJS database, real English.
 * B182 (TRD-112, TRD-113): a finished month with no spending is not said to be "close to the months before it".
 * B183 (TRD-113): a month of net refunds says its Spent as money back, as Home and Reports do.
 * B184 (TRD-130): a re-read that fails says so in place of the figures it could not refresh.
 */
import React from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import i18next from 'i18next';
import en from '../../../../../src/i18n/locales/en.json';
import {TrendsScreen} from '../../../../../src/features/reports/pro/TrendsScreen';
import * as trendsService from '../../../../../src/data/services/trendsService';
import {createRefund} from '../../../../../src/data/services/refundService';
import * as services from '../../../../harness/services';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {renderInApp} from '../../../../harness/render';
import {getErrorLog, clearErrorLog} from '../../../../../src/platform/errorLog';

// Real English: this suite reads the words a user reads.
const mockI18n = i18next.createInstance();
jest.mock('react-i18next', () => ({
  useTranslation: () => ({t: mockI18n.t.bind(mockI18n), i18n: mockI18n}),
}));
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));
jest.mock('../../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `₹${n}`}));

beforeAll(async () => {
  await mockI18n.init({lng: 'en', resources: {en: {translation: en}}, interpolation: {escapeValue: false}});
  // The cases' day: 6 Dec 2026, so November is the last finished month.
  jest.useFakeTimers({now: new Date(2026, 11, 6, 12, 0, 0), advanceTimers: true});
  setEntitlement({state: 'subscribed'});
});
afterAll(() => {
  jest.useRealTimers();
  setEntitlement();
});
afterEach(() => jest.restoreAllMocks());

let userId = '';
let food = '';
beforeEach(async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  userId = await services.createUser('New', '');
  food = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCategories());
});

const columns = () => screen.queryAllByLabelText(/^[A-Z][a-z]+ 20\d\d( so far)?: /);
const show = async () => {
  await renderInApp(<TrendsScreen />);
  await waitFor(() => expect(columns().length).toBeGreaterThan(0));
};

it('B182 TRD-112 a finished month with no entry is not called close to the months before it', async () => {
  await services.createExpense(userId, 'Groceries', 1000, '', food, '2026-01-05T10:00:00');
  await services.createExpense(userId, 'Groceries', 1000, '', food, '2026-02-05T10:00:00');
  await show();
  expect(screen.getByText('Stood out in Nov')).toBeTruthy();
  expect(screen.queryByText(/close to the months before it/)).toBeNull();
  expect(screen.getByText('Nothing to compare: Nov 2026 had no spending.')).toBeTruthy();
});

it('B182 B183 TRD-113 a month of refunds only: Spent reads as money back, and the line under it is true', async () => {
  const shirt = await services.createExpense(userId, 'Shirt', 1000, '', food, '2026-09-05T10:00:00');
  await createRefund(shirt, {amount: 500, date: '2026-11-10T10:00:00', note: ''});
  await show();
  await fireEvent.press(screen.getByLabelText(/^November 2026: /));
  expect(screen.getByLabelText('Spent, ₹500 back')).toBeTruthy();
  expect(screen.queryByLabelText(/Spent, .*-/)).toBeNull();
  expect(screen.getByLabelText('November 2026: money in ₹0, spent ₹500 back, kept ₹500')).toBeTruthy();
  expect(screen.queryByText(/close to the months before it/)).toBeNull();
  expect(screen.getByText('Nothing to compare: Nov 2026 had no spending.')).toBeTruthy();
});

it('B184 TRD-130 a re-read that fails says so in place of the old figures, logs once, and the figures come back', async () => {
  await services.createExpense(userId, 'Groceries', 600, '', food, '2026-11-05T10:00:00');
  await services.createExpense(userId, 'Chai', 20, '', food, '2026-12-02T08:00:00');
  await show();
  expect(screen.getByLabelText('Spent, ₹20')).toBeTruthy();
  clearErrorLog();

  jest.spyOn(trendsService, 'getTrends').mockRejectedValueOnce(new Error('disk I/O error'));
  // A new entry makes the screen read again; that read fails.
  await act(() => services.createExpense(userId, 'Bus', 30, '', food, '2026-12-03T08:00:00'));
  await waitFor(() => expect(screen.getByText('The trends could not be read. Please try again.')).toBeTruthy());
  // Not the figures from before the entry, which are no longer true.
  expect(screen.queryByLabelText('Spent, ₹20')).toBeNull();
  expect(columns()).toHaveLength(0);
  expect(screen.queryByText('Trends appear once you have entries in more than one month.')).toBeNull();
  expect(getErrorLog().filter(entry => entry.message.includes('disk I/O error'))).toHaveLength(1);
  expect(screen.getByLabelText('Share as PDF').props['accessibilityState']).toEqual(
    expect.objectContaining({disabled: true}),
  );

  // The next read works: the figures are back, with the new entry.
  await act(() => services.createExpense(userId, 'Tea', 10, '', food, '2026-12-04T08:00:00'));
  await waitFor(() => expect(screen.getByLabelText('Spent, ₹60')).toBeTruthy());
  expect(screen.queryByText('The trends could not be read. Please try again.')).toBeNull();
});
