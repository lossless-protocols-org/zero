/**
 * Reports for a picked range (3.0 Pro, P11): the range's own total, daily
 * average, the money-in card with its whole sum, and "where it went", with
 * no budget (a month's), each category opening its rows for the same days;
 * and "Share as PDF" hands over exactly the range on screen. Real
 * LokiJS database; the date picker and the PDF module are stand-ins.
 *
 * X24 (design audit 2026-12): the share button has no ProSlot of its own. The
 * tier still decides: HomeStack registers this screen only with Pro, and Pro's
 * capabilities are all or nothing (capsOf), so the old "expired, no button"
 * case cannot be reached and its test is gone.
 *
 * Fix run F1: F64 (A-024, I-047: the money-in card on a range with no money
 * in), F79 (A-040: From and To clipped the year at the largest text), F90
 * (the rate a day divided in money units).
 */
import React from 'react';
import {act, fireEvent, screen, waitFor, within} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {StyleSheet} from 'react-native';
import {RangeReportScreen} from '../../../../../src/features/reports/pro/RangeReportScreen';
import * as reportPdf from '../../../../../src/pro/reportPdf';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {setMockTranslations} from '../../../../harness/mocks/reactI18next';
import {REPORTS_NOW, seedReports} from '../../../../harness/reportsSeed';
import {renderInApp} from '../../../../harness/render';
import {handlerOf} from '../../../../harness/handlers';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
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
  jest.useFakeTimers({now: REPORTS_NOW, advanceTimers: true});
  setEntitlement({state: 'subscribed'});
  await seedReports();
  setMockTranslations({
    'common.fieldValue': '{{field}}, {{value}}',
    'reports.rangeDays': '{{count}} days',
    'reports.rangeBack': '{{amount}} came back in these days',
    'reports.rangeLabel': '{{from}} – {{to}}',
    // The seed's categories are default names, shown through their translations.
    'defaultCategories.food': 'Food',
  });
});
afterAll(() => {
  jest.useRealTimers();
  setMockTranslations({});
  setEntitlement();
});
afterEach(() => jest.restoreAllMocks());

const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
beforeEach(() => {
  mockWindow.fontScale = 1;
});

/** Sets a date field as its picker would. */
const pickDay = async (field: 'reports.rangeFrom' | 'reports.rangeTo', day: string) => {
  const node = screen.getByLabelText(new RegExp(`^${field.replace('.', '\\.')}, `));
  await act(async () => handlerOf<[string]>(node, 'setCreatedAt')(`${day}T09:00:00`));
};

const show = async () => {
  await renderInApp(<RangeReportScreen />);
  await waitFor(() => expect(screen.getByLabelText(/^reports\.total, /)).toBeTruthy());
};

it('shows the last 30 days: the total, the daily average, what came back, the calendar and the categories', async () => {
  await show();
  expect(screen.getByText('30 days')).toBeTruthy();
  // 400 + 900 + 450 + 20 − 300 over 30 days.
  expect(screen.getByLabelText('reports.total, ₹1470')).toBeTruthy();
  expect(screen.getByLabelText('reports.avgPerDay, ₹49')).toBeTruthy();
  expect(screen.getByText('₹300 came back in these days')).toBeTruthy();
  // One calendar cell per day of the range.
  expect(
    screen.getAllByRole('button').filter(node => /2026/.test(String(node.props['accessibilityLabel']))),
  ).toHaveLength(
    30 + 2, // the thirty days and the two date fields
  );
  expect(screen.getByText('Food')).toBeTruthy();
  expect(screen.getByText('Fuel')).toBeTruthy();
});

it('has no budget, and a category opens its rows for the same days', async () => {
  await show();
  expect(screen.queryByText('reports.setBudget')).toBeNull();
  await fireEvent.press(screen.getByText('Food'));
  expect(navigate).toHaveBeenCalledWith('CategoryTransactionScreen', {
    categoryId: expect.any(String),
    range: {from: '2026-10-17', to: '2026-11-15'},
  });
});

// P5-R1 (design audit 2026-12, D-D): these days have no value change and no check gap, so the
// card says so in one line, and net worth changed by Kept alone.
// F64 (proven by RNG-010): the card shows only with money in or a gap, so the range starts on
// 1 October, a day money came in (the last 30 days have none).
it('with Pro the money-in card carries the whole sum: no gap here, so net worth changed by Kept', async () => {
  await show();
  await pickDay('reports.rangeFrom', '2026-10-01');
  await waitFor(() => expect(screen.getByTestId('money-in-gaps')).toBeTruthy());
  const valueOf = (field: string): string => {
    const node = screen.getByLabelText(new RegExp(`^${field.replace('.', '\\.')}, `));
    return String(node.props['accessibilityLabel']).slice(field.length + 2);
  };
  const amount = (text: string): number => Number(text.replace(/[₹+\u2060]/g, '').replace('−', '-'));
  // Kept is Money in − Spent (here below zero, "more than came in").
  const sum = amount(valueOf('reports.moneyIn')) - amount(valueOf('reports.spent'));
  expect(amount(valueOf('reports.netWorthChanged'))).toBeCloseTo(sum, 6);
  expect(screen.getByText('reports.gapNone')).toBeTruthy();
  expect(screen.queryByText('reports.grossGaps')).toBeNull();
});

// PD1 (design audit 2026-12): share is the bar's trailing 48 IconButton, said "Share as PDF";
// the outline button at the bottom of the page is gone.
it('"Share as PDF" sits in the bar and hands over the range on screen, headed by its days', async () => {
  const shared = jest.spyOn(reportPdf, 'shareReportPdf').mockResolvedValue('shared');
  // PD2: the sheet that says what the PDF holds answers Share.
  jest.spyOn(SheetManager, 'show').mockResolvedValue(true);
  await show();
  expect(screen.queryByText('reports.sharePdf')).toBeNull();
  const button = within(screen.getByTestId('app-bar-trailing')).getByLabelText('reports.sharePdf');
  expect(StyleSheet.flatten(button.props['style'])).toMatchObject({width: 48, height: 48});
  await act(async () => {
    await fireEvent.press(button);
  });
  const [doc, name] = shared.mock.calls[0] ?? [];
  expect(name).toBe('zero 2026-10-17 2026-11-15');
  expect(doc?.subtitle).toMatch(/17.*2026 – .*15.*2026/);
  const text = JSON.stringify(doc);
  expect(text).toContain('Feast');
  expect(text).not.toContain('Groceries'); // 5 October is before the range
  expect(text).not.toContain('pdfBudget');
});

// RNG-010: 3 November has a refund and no money in, and no gap: nothing for the money-in card to say.
it('hides the money in card for days with no money in and no gap; what came back keeps its own line', async () => {
  await show();
  await pickDay('reports.rangeFrom', '2026-11-03');
  await pickDay('reports.rangeTo', '2026-11-03');
  await waitFor(() => expect(screen.getByText('1 days')).toBeTruthy());
  await waitFor(() => expect(screen.getByText('₹300 came back in these days')).toBeTruthy());
  expect(screen.queryByLabelText(/^reports\.moneyIn, /)).toBeNull();
  expect(screen.queryByTestId('money-in-gaps')).toBeNull();
});

it('stacks the From and To dates at large text so the year shows', async () => {
  await show();
  expect(StyleSheet.flatten(screen.getByTestId('range-dates').props['style'])).toMatchObject({flexDirection: 'row'});
  await screen.unmount();
  mockWindow.fontScale = 2;
  await show();
  expect(StyleSheet.flatten(screen.getByTestId('range-dates').props['style']).flexDirection).not.toBe('row');
});
