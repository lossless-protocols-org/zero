/**
 * Trends (3.0 Pro, P12; redesigned as one chart): months as columns that say
 * their figures, the tapped month's money in, spent and kept above them, what
 * stood out in the last finished month as tiles (shares first), and the
 * categories, each of which can take over the chart; with nothing entered it
 * says so. "Share as PDF" hands over the months on screen. T1 (design audit
 * 2026-12): the category rows sum the months shown, or follow the tapped
 * month, and their label says which; the old change column is gone.
 * Phase 3 (design audit 2026-12): the period is a PeriodTitle (P4-H7: the
 * month's name this year, said in full with ", so far"), the tiles' captions
 * are a few words (P5-TR1), and the not-figures line is a HintDisclosure that
 * keeps a chip once learnt. Real LokiJS database.
 * Fix run F1: F62 (A-022, I-043: a tapped column could not be let go), F63
 * (A-023, I-045: Trends ignored the month chosen in Month and had no chevrons).
 */
import React from 'react';
import {act, fireEvent, screen, waitFor} from '@testing-library/react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {StyleSheet} from 'react-native';
import i18next from 'i18next';
import en from '../../../../../src/i18n/locales/en.json';
import {TrendsScreen} from '../../../../../src/features/reports/pro/TrendsScreen';
import {TREND_CHART_HEIGHT} from '../../../../../src/features/reports/components/TrendColumns';
import * as reportPdf from '../../../../../src/pro/reportPdf';
import * as services from '../../../../harness/services';
import {store} from '../../../../../src/store/store';
import {resetSession} from '../../../../../src/store/rootReducer';
import {fetchUserData} from '../../../../../src/store/slices/userIdSlice';
import {fetchCategories} from '../../../../../src/store/slices/categoryDataSlice';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {REPORTS_NOW, seedReports} from '../../../../harness/reportsSeed';
import {renderInApp} from '../../../../harness/render';
import {StorageService} from '../../../../../src/platform/storage';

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
// TRD-026: the system text size; jest's own window otherwise (750 × 1334 at 2).
const mockWindow = {width: 750, height: 1334, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('../../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `₹${n}`}));

beforeAll(async () => {
  await mockI18n.init({lng: 'en', resources: {en: {translation: en}}, interpolation: {escapeValue: false}});
  jest.useFakeTimers({now: REPORTS_NOW, advanceTimers: true});
  setEntitlement({state: 'subscribed'});
  await seedReports();
});
afterAll(() => {
  jest.useRealTimers();
  setEntitlement();
});
afterEach(() => jest.restoreAllMocks());
// Each test is a first view: the not-figures hint folds after three (HintDisclosure).
beforeEach(() => {
  StorageService.setNumber('hint_seen_trends.notFigures', 0);
  mockWindow.fontScale = 1;
});

/** The chart's columns: buttons that start with their month. */
const columns = () => screen.queryAllByLabelText(/^[A-Z][a-z]+ 20\d\d( so far)?: /);
const labels = () => columns().map(node => String(node.props['accessibilityLabel']));
const show = async () => {
  await renderInApp(<TrendsScreen />);
  await waitFor(() => expect(columns().length).toBeGreaterThan(0));
};
const styleOf = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props['style']);

it('REP-3: opens on this month so far (board a-trends): its money in, spent and kept above the chart', async () => {
  await show();
  // November so far: nothing came in, 170 went out; kept below zero, with the minus sign (REP-4).
  expect(screen.getByRole('header', {name: 'November 2026, so far'})).toBeTruthy();
  expect(screen.getByLabelText('Money in, ₹0')).toBeTruthy();
  expect(screen.getByLabelText('Spent, ₹170')).toBeTruthy();
  expect(screen.getByLabelText('Kept, −\u2060₹170')).toBeTruthy();
  expect(columns().map(node => node.props['accessibilityState'])).toEqual([
    {selected: false},
    {selected: false},
    {selected: false},
    {selected: false},
    {selected: false},
    {selected: true},
  ]);
  // October, the last finished month: 5,000 came in, 1,900 went out.
  await fireEvent.press(screen.getByLabelText(/^October 2026: /));
  expect(screen.getByRole('header', {name: 'October 2026'})).toBeTruthy();
  expect(screen.getByLabelText('Money in, ₹5000')).toBeTruthy();
  expect(screen.getByLabelText('Spent, ₹1900')).toBeTruthy();
  expect(screen.getByLabelText('Kept, ₹3100')).toBeTruthy();
  expect(screen.getByText('62% of money in')).toBeTruthy();
});

// TRD-026 (F78 rest, iOS AX5): at the largest text the month's figures ("Spe/nt", "Kep/t"), the tiles
// ("usual/ly", "spend/ing") and the category rows ("Shopp…") broke inside a word or were cut. The text
// is never shrunk (type scale at 4/4): each figure and each tile takes the full width, and a category
// row puts its name on a line of its own, whole.
// Placed before the tests that wipe the seeded months ("with nothing entered yet"): it reads them.
describe('at the largest text size', () => {
  const wholeWidth = (label: string | RegExp) =>
    StyleSheet.flatten(screen.getByLabelText(label).props['style']).flexBasis;

  it('gives every figure and every tile the full width, so no word is split', async () => {
    mockWindow.fontScale = 3.1;
    await show();
    expect(wholeWidth('Spent, ₹170')).toBe('100%');
    expect(wholeWidth('Kept, −\u2060₹170')).toBe('100%');
    expect(wholeWidth(/^You kept 62% of the money/)).toBe('100%');
  });

  it('puts a category’s name on a line of its own, never cut to one line', async () => {
    mockWindow.fontScale = 3.1;
    await show();
    const row = screen.getByLabelText('Food, ₹2420 over 6 months');
    expect(StyleSheet.flatten(row.props['style']).flexWrap).toBe('wrap');
    const name = screen.getAllByText('Food').find(node => node.props['numberOfLines'] !== 1 && node.props['style']);
    expect(name).toBeDefined();
    expect(StyleSheet.flatten(name?.props['style']).flexBasis).toBe('100%');
  });

  it('keeps three figures and two tiles to a row, and a row’s name to one line, at the usual sizes', async () => {
    await show();
    expect(wholeWidth('Spent, ₹170')).toBe(84);
    expect(wholeWidth(/^You kept 62% of the money/)).toBe('45%');
    const row = screen.getByLabelText('Food, ₹2420 over 6 months');
    expect(StyleSheet.flatten(row.props['style']).flexWrap).toBeUndefined();
  });
});

it('draws six months, each column saying its month and three figures; the newest says it is still running', async () => {
  await show();
  expect(labels()).toEqual([
    'June 2026: money in ₹0, spent ₹0, kept ₹0',
    'July 2026: money in ₹0, spent ₹0, kept ₹0',
    'August 2026: money in ₹5000, spent ₹1000, kept ₹4000',
    'September 2026: money in ₹5000, spent ₹1000, kept ₹4000',
    'October 2026: money in ₹5000, spent ₹1900, kept ₹3100',
    // REP-4: below zero with the minus sign (U+2212), never a hyphen.
    'November 2026 so far: money in ₹0, spent ₹170, kept −\u2060₹170',
  ]);
  // One line under the chart, as drawn: the dashed line's words, then the running month.
  expect(screen.getByText('your usual spending · Nov is still running')).toBeTruthy();
  // What is not a figure of the record says so, once, at the end (thesis S3).
  expect(
    screen.getByText('Percentages, the usual line and the small bars are comparisons, not totals of your record.'),
  ).toBeTruthy();
  // Three finished months have entries: nothing is said about needing more.
  expect(screen.queryByText(/^Trends need two finished months/)).toBeNull();
});

it('a column is as tall as the money in, split into spent and kept; a month with no money in is spending alone', async () => {
  await show();
  // All on one scale: the 5,000 that came in is the full height.
  expect(styleOf('trend-spent-2026-10').height).toBeCloseTo((1900 / 5000) * TREND_CHART_HEIGHT);
  expect(styleOf('trend-kept-2026-10').height).toBeCloseTo((3100 / 5000) * TREND_CHART_HEIGHT - 2);
  expect(screen.queryByTestId('trend-over-2026-10')).toBeNull();
  // November so far: nothing came in, 170 went out.
  expect(styleOf('trend-spent-2026-11').height).toBeCloseTo((170 / 5000) * TREND_CHART_HEIGHT);
  expect(screen.queryByTestId('trend-kept-2026-11')).toBeNull();
  expect(screen.queryByTestId('trend-over-2026-11')).toBeNull();
  expect(styleOf('trend-column-2026-11').opacity).toBe(0.55);
  // The usual spending: 1,300 a month over August to October.
  expect(styleOf('trend-usual-line').bottom).toBeCloseTo(3 + (1300 / 5000) * TREND_CHART_HEIGHT);
});

it('under Kept: the value change and Unexplained of the month shown, with the gaps found (thesis S4, S6)', async () => {
  await show();
  expect(await screen.findByText('Value change ₹0 · Check gap ₹0 (gaps found ₹0)')).toBeTruthy();
});

it('the figures follow the tapped column; the month still running says "so far" and shows kept below zero', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText(/^September 2026: /));
  expect(screen.getByRole('header', {name: 'September 2026'})).toBeTruthy();
  expect(screen.getByLabelText('Spent, ₹1000')).toBeTruthy();
  expect(screen.getByLabelText('Kept, ₹4000')).toBeTruthy();
  expect(screen.getByLabelText(/^September 2026: /).props['accessibilityState']).toEqual({selected: true});

  await fireEvent.press(screen.getByLabelText(/^November 2026 so far: /));
  expect(screen.getByRole('header', {name: 'November 2026, so far'})).toBeTruthy();
  expect(screen.getByLabelText('Money in, ₹0')).toBeTruthy();
  expect(screen.getByLabelText('Kept, −\u2060₹170')).toBeTruthy();
  // No money in: no share of it.
  expect(screen.queryByText(/% of money in$/)).toBeNull();
  // F62 (TRD-011): the running month is the one shown untapped, so tapping it lets the pick go and
  // the rows are the months' totals again (they read "in November 2026 so far" before).
  expect(screen.getByLabelText('Fuel, ₹1650 over 6 months')).toBeTruthy();
});

// F62 (A-022, I-043, TRD-011): once a column was tapped nothing brought back the 6-month totals.
it('lets a tapped column go when it is tapped again, and the rows are the months’ totals again', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText(/^October 2026: /));
  expect(screen.getByLabelText('Food, ₹1500 in October 2026')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^October 2026: /));
  expect(screen.getByRole('header', {name: 'November 2026, so far'})).toBeTruthy();
  expect(screen.getByLabelText('Food, ₹2420 over 6 months')).toBeTruthy();
  expect(screen.getByLabelText(/^October 2026: /).props['accessibilityState']).toEqual({selected: false});
});

// F63 (A-023, I-045, TRD-018): the chart always ended at this month and had no way to step back.
it('steps back a month with the chevron: the chart ends there, and what stood out is the month before', async () => {
  const {setMonthSelection} =
    require('../../../../../src/store/slices/monthSelectionSlice') as typeof import('../../../../../src/store/slices/monthSelectionSlice');
  await show();
  try {
    await fireEvent.press(screen.getByLabelText('Previous month'));
    await waitFor(() => expect(labels().at(-1)).toBe('October 2026: money in ₹5000, spent ₹1900, kept ₹3100'));
    expect(labels()).toHaveLength(6);
    expect(labels()[0]).toMatch(/^May 2026: /);
    // October is a whole month: no "so far", and its share of money in is said.
    expect(screen.getByRole('header', {name: 'October 2026'})).toBeTruthy();
    expect(screen.getByText('62% of money in')).toBeTruthy();
    expect(screen.getByRole('header', {name: 'Stood out in Sep'})).toBeTruthy();
    expect(screen.queryByText(/is still running/)).toBeNull();
    await fireEvent.press(screen.getByLabelText('Next month'));
    await waitFor(() => expect(labels().at(-1)).toMatch(/^November 2026 so far: /));
  } finally {
    store.dispatch(setMonthSelection({monthIndex: 10, year: 2026}));
  }
});

it('3 months, 6 months or a year', async () => {
  await show();
  expect(screen.getByRole('radio', {name: '6 months'}).props['accessibilityState']).toEqual({checked: true});
  expect(screen.getByText('6M')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', {name: '3 months'}));
  expect(columns()).toHaveLength(3);
  // September and October are the finished months shown: 1,450 a month.
  expect(styleOf('trend-usual-line').bottom).toBeCloseTo(3 + (1450 / 5000) * TREND_CHART_HEIGHT);
  await fireEvent.press(screen.getByText('1Y'));
  expect(columns()).toHaveLength(12);
});

it('what stood out in the last finished month, as tiles: shares first, each a whole sentence to a screen reader', async () => {
  await show();
  expect(screen.getByRole('header', {name: 'Stood out in Oct'})).toBeTruthy();
  const words = /^(of money in kept|kept, usually|of spending was|spending against your usual|since|Food vs)/;
  // T5 (design audit 2026-12): the kept tile is the share and its usual ("62% kept, usually 80%");
  // a plain "of money in kept" tile with the same 62% no longer sits beside it.
  expect(screen.getAllByText(words).map(node => node.props['children'])).toEqual([
    'kept, usually 80%',
    'of spending was Food',
    'spending against your usual',
    // T4: the stretch is named by its first month (August), not a count.
    'since Aug',
    'Food vs usual',
  ]);
  expect(screen.getAllByText('62%')).toHaveLength(1);
  expect(screen.queryByText(/pts$/)).toBeNull();
  expect(screen.getByText('79%')).toBeTruthy();
  expect(screen.getByText('+90%')).toBeTruthy();
  expect(screen.getByText('Highest')).toBeTruthy();

  expect(screen.getByLabelText('You kept 62% of the money that came in, 18 points below your usual 80%.')).toBeTruthy();
  expect(screen.getByLabelText('Food was the biggest category: 79% of spending (₹1500).')).toBeTruthy();
  expect(
    screen.getByLabelText('You spent 90% more than your average of the 2 months before (₹1900 against ₹1000).'),
  ).toBeTruthy();
  expect(screen.getByLabelText('It was the highest spending since August 2026.')).toBeTruthy();
  expect(
    screen.getByLabelText('Food was 150% above its average of the 2 months before (₹1500 against ₹600).'),
  ).toBeTruthy();
});

// T1 (B4): the rows used to show the running month under a "6 months" label (₹0 on 4 December).
// Untapped they are the range's sums; a tapped column switches them, and the label, to that month.
it('the categories sum the months shown; a tapped month switches the rows and their label to it', async () => {
  await show();
  expect(screen.getByRole('header', {name: 'Categories'})).toBeTruthy();
  // June to November: food 600 + 600 + 1500 − 280 (November's refund beats its chai); fuel 400 × 3 + 450.
  expect(screen.getByLabelText('Food, ₹2420 over 6 months')).toBeTruthy();
  expect(screen.getByLabelText('Fuel, ₹1650 over 6 months')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^October 2026: /));
  expect(screen.getByLabelText('Food, ₹1500 in October 2026')).toBeTruthy();
  expect(screen.getByLabelText('Fuel, ₹400 in October 2026')).toBeTruthy();
  // The section's label names the month, as the period title above the chart does ("October" this year).
  expect(screen.getByText('October 2026')).toBeTruthy();
  expect(screen.getByRole('header', {name: 'October 2026'})).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(/^September 2026: /));
  expect(screen.getByLabelText('Food, ₹600 in September 2026')).toBeTruthy();
});

it('tapping a category shows it in the chart; tapping it again, or "All spending", brings all spending back', async () => {
  await show();
  expect(screen.queryByText('All spending')).toBeNull();
  // October, the last finished month, is the one whose figures are shown.
  await fireEvent.press(screen.getByLabelText(/^October 2026: /));
  await fireEvent.press(screen.getByLabelText(/^Fuel, /));
  expect(labels().slice(-4)).toEqual([
    'August 2026: ₹400',
    'September 2026: ₹400',
    'October 2026: ₹400',
    'November 2026 so far: ₹450',
  ]);
  expect(screen.getByLabelText(/^Fuel, /).props['accessibilityState']).toEqual({selected: true});
  // Its spending only: one figure, one colour, on its own scale (November's 450).
  expect(screen.getByLabelText('Spent on Fuel, ₹400')).toBeTruthy();
  expect(screen.queryByLabelText(/^Kept, /)).toBeNull();
  expect(screen.queryByLabelText(/^Money in, /)).toBeNull();
  expect(screen.queryByTestId('trend-kept-2026-10')).toBeNull();
  expect(styleOf('trend-spent-2026-10').height).toBeCloseTo((400 / 450) * TREND_CHART_HEIGHT);

  // The same row again.
  await fireEvent.press(screen.getByLabelText(/^Fuel, /));
  expect(screen.queryByText('All spending')).toBeNull();
  expect(screen.getByLabelText('Kept, ₹3100')).toBeTruthy();
  expect(screen.getByTestId('trend-kept-2026-10')).toBeTruthy();

  // Another category, then the chip.
  await fireEvent.press(screen.getByLabelText(/^Food, /));
  expect(screen.getByLabelText('Spent on Food, ₹1500')).toBeTruthy();
  await fireEvent.press(screen.getByText('All spending'));
  expect(screen.queryByText('All spending')).toBeNull();
  expect(labels().at(-2)).toBe('October 2026: money in ₹5000, spent ₹1900, kept ₹3100');
});

it('"Share as PDF" hands over the months on screen and the sentences', async () => {
  const shared = jest.spyOn(reportPdf, 'shareReportPdf').mockResolvedValue('shared');
  // PD2: the sheet that says what the PDF holds answers Share.
  jest.spyOn(SheetManager, 'show').mockResolvedValue(true);
  await show();
  await act(async () => {
    await fireEvent.press(screen.getByLabelText('Share as PDF'));
  });
  const [doc, name] = shared.mock.calls[0] ?? [];
  expect(name).toBe('zero trends 2026-06 2026-11');
  expect(doc).toMatchObject({title: 'Trends', subtitle: 'Jun 2026 – Nov 2026'});
  const text = JSON.stringify(doc);
  expect(text).toContain('What stood out in Oct 2026');
  expect(text).toContain('You spent 90% more than your average of the 2 months before');
  expect(text).toContain('₹4070');
});

it('with nothing entered yet it says so, and draws no chart', async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  await services.createUser('New', '');
  await store.dispatch(fetchUserData());
  await renderInApp(<TrendsScreen />);
  await waitFor(() =>
    expect(screen.getByText('Trends appear once you have entries in more than one month.')).toBeTruthy(),
  );
  expect(columns()).toHaveLength(0);
  // N170 (design audit 2026-12): nothing to share, and the button looks it (IconButton's disabled dim).
  const share = screen.getByLabelText('Share as PDF');
  expect(share.props['accessibilityState']).toEqual(expect.objectContaining({disabled: true}));
  expect(StyleSheet.flatten(share.props['style'])).toMatchObject({opacity: 0.38});
});

it('with one finished month it draws what there is and says trends need two', async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  const userId = await services.createUser('New', '');
  const food = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
  await services.createExpense(userId, 'Groceries', 600, '', food, '2026-10-05T10:00:00');
  await services.createExpense(userId, 'Chai', 20, '', food, '2026-11-15T08:00:00');
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCategories());
  await show();
  expect(columns()).toHaveLength(6);
  expect(screen.getByText('Trends need two finished months. Until then, this shows what there is.')).toBeTruthy();
  // No average is made up from one month.
  expect(screen.queryByTestId('trend-usual-line')).toBeNull();
  expect(screen.queryByText(/your usual spending/)).toBeNull();
  // No money in: October is its spending alone, the full height.
  expect(styleOf('trend-spent-2026-10').height).toBeCloseTo(TREND_CHART_HEIGHT);
  // What can be said of one month is still said.
  expect(screen.getByLabelText('Food was the biggest category: 100% of spending (₹600).')).toBeTruthy();
});

// T2 (design audit 2026-12, REP-3 kept): Trends still opens on this month so far, but a few days
// of it are no result: its share of money in is not said until the month is over. A finished
// month, tapped, says it.
it('the month still running does not say its share of money in; a finished month does', async () => {
  await services.deleteAllData();
  store.dispatch(resetSession());
  const userId = await services.createUser('New', '');
  const food = await services.createCategory('Food', userId, 'pizza', '#111111', 'expense');
  await services.createExpense(userId, 'Groceries', 600, '', food, '2026-10-05T10:00:00');
  await services.createExpense(userId, 'Chai', 20, '', food, '2026-11-15T08:00:00');
  await services.createIncome(userId, {categoryId: `inc_${userId}`, amount: 2000, date: '2026-10-01', note: ''});
  await services.createIncome(userId, {categoryId: `inc_${userId}`, amount: 1000, date: '2026-11-10', note: ''});
  await store.dispatch(fetchUserData());
  await store.dispatch(fetchCategories());
  await show();
  expect(screen.getByRole('header', {name: 'November 2026, so far'})).toBeTruthy();
  expect(screen.getByLabelText('Money in, ₹1000')).toBeTruthy();
  expect(screen.queryByText(/% of money in$/)).toBeNull();
  await fireEvent.press(screen.getByLabelText(/^October 2026: /));
  // 2,000 in, 600 out: 1,400 kept.
  expect(screen.getByText('70% of money in')).toBeTruthy();
});
