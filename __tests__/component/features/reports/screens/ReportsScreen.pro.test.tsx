/**
 * What Pro adds to Reports, and where (UX revamp v2): Trends as a second tab,
 * "Share as PDF" in the header, a custom range as one more choice in the
 * month picker. Without Pro none of the three exists (law L8): the screen is
 * exactly the free one. Real LokiJS database.
 * Fix run F1: F90 (the rate a day, half up), F60 (a month of money back, C18).
 * Owner walk 2026-12-12: the summary's rhythm (ask 1) and the gap under the tabs (ask 3).
 */
import React from 'react';
import {act, fireEvent, screen, waitFor, within} from '@testing-library/react-native';
import {StyleSheet} from 'react-native';
import {SheetManager} from 'react-native-actions-sheet';
import {ReportsScreen} from '../../../../../src/features/reports/screens/ReportsScreen';
import {TrendsBody} from '../../../../../src/features/reports/pro/TrendsBody';
import {navigate} from '../../../../../src/platform/navigationUtils';
import {setEntitlement} from '../../../../harness/mocks/entitlement';
import {seedAccounts} from '../../../../harness/accountsSeed';
import {renderInApp} from '../../../../harness/render';
import {acceptCheckpoint} from '../../../../../src/data/services/checkpointService';
import {todayIsoDay} from '../../../../../src/domain/dates';
import {createExpense} from '../../../../../src/data/services/expenseService';
import {createRefund} from '../../../../../src/data/services/refundService';
import {upsertBudget} from '../../../../../src/data/services/budgetService';
import {TABS_GAP} from '../../../../../src/ui/globalStyles';

jest.mock('react-i18next', () => require('../../../../harness/mocks/reactI18next'));
jest.mock('../../../../../src/pro/entitlementStore', () =>
  require('../../../../harness/mocks/entitlement').entitlementStoreMock(),
);
jest.mock('../../../../../src/platform/navigationUtils', () => ({goBack: jest.fn(), navigate: jest.fn()}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  ...require('../../../../harness/mocks/focusEffect'),
}));

beforeEach(async () => {
  await seedAccounts();
  jest.mocked(navigate).mockClear();
});
afterEach(() => {
  setEntitlement();
  jest.restoreAllMocks();
});

/** Every timer API but Date, for a test that fixes the day and nothing else. */
const fakeDateOnly = (now: Date) =>
  jest.useFakeTimers({
    now,
    doNotFake: [
      'setTimeout',
      'clearTimeout',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'nextTick',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'hrtime',
      'performance',
    ],
  });
const settle = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const show = async () => {
  // As HomeStack mounts it: Trends is handed over by ProStack (L8) and shown only with Pro.
  await renderInApp(<ReportsScreen trendsBody={TrendsBody} />);
  await settle();
};
/** Opens the month picker and returns what Reports handed it. */
const pickerPayload = async (): Promise<{onCustomRange?: () => void}> => {
  const shown = jest.spyOn(SheetManager, 'show').mockResolvedValue(undefined);
  // The month's own name is the button's label ("November 2026").
  const [monthButton] = screen.getAllByLabelText(/^\D+ \d{4}$/);
  if (!monthButton) {
    throw new Error('no month button');
  }
  await fireEvent.press(monthButton);
  const call = shown.mock.calls.find(([id]) => id === 'month-year-picker-sheet');
  return (call?.[1] as {payload: {onCustomRange?: () => void}}).payload; // the picker's own payload
};

it('without Pro: no tabs, no share, no custom range', async () => {
  await show();
  expect(screen.queryByText('reports.tabTrends')).toBeNull();
  expect(screen.queryByLabelText('reports.sharePdf')).toBeNull();
  expect((await pickerPayload()).onCustomRange).toBeUndefined();
});

// PD1, RP7 (design audit 2026-12): share is the bar's 48 IconButton, and Trends is a second body of
// this screen, switched in place where it navigated to a screen of its own.
it('with Pro: share is in the bar, Trends is a tab whose body shows here, and a custom range is offered', async () => {
  setEntitlement({state: 'subscribed'});
  await show();
  const share = within(screen.getByTestId('app-bar')).getByLabelText('reports.sharePdf');
  expect(StyleSheet.flatten(share.props['style'])).toMatchObject({width: 48, height: 48});
  expect(screen.queryByTestId('trends-body')).toBeNull();
  await fireEvent.press(screen.getByText('reports.tabTrends'));
  expect(navigate).not.toHaveBeenCalledWith('TrendsScreen');
  expect(screen.getByTestId('trends-body')).toBeTruthy();
  // One bar, one share action: it shares whichever body is showing.
  expect(within(screen.getByTestId('app-bar')).getByLabelText('reports.sharePdf')).toBeTruthy();
  await fireEvent.press(screen.getByText('reports.tabMonth'));
  expect(screen.queryByTestId('trends-body')).toBeNull();
  const payload = await pickerPayload();
  payload.onCustomRange?.();
  expect(navigate).toHaveBeenLastCalledWith('RangeReportScreen');
});

it('with Pro the money-in card carries the month’s whole sum; without Pro it shows none of it', async () => {
  const seed = await seedAccounts();
  // The bank held 5,000; counted today at 4,700: 300 the entries do not explain.
  await acceptCheckpoint(seed.userId, {accountId: seed.bank, balance: 4700, date: todayIsoDay(), note: ''});
  await show();
  expect(screen.queryByTestId('money-in-gaps')).toBeNull();

  // The same screen, once Pro is on: it reads the month's whole sum then.
  await act(async () => setEntitlement({state: 'subscribed'}));
  await waitFor(() => expect(screen.getByTestId('money-in-gaps')).toBeTruthy());
  expect(screen.getByText('reports.unexplained')).toBeTruthy();
  // Unexplained −300, and with nothing else this month net worth changed by the same −300.
  expect(screen.getAllByText(/^−.*300(\.00)?$/)).toHaveLength(2);
  expect(screen.getByText('reports.grossGaps')).toBeTruthy();
  expect(screen.getByText('reports.netWorthChanged')).toBeTruthy();
});

/**
 * RP1, P5-R1, P4-H10 (design audit 2026-12, ruling D-O): the headline is
 * "Spent in <Month>" over the month's figure, and the daily rate is its
 * companion, said as a rate. REP-1 still holds: the rate divides what was
 * spent by the days so far, not all the month's days. RP2: everything under
 * the tabs scrolls, the period title and the figure included.
 */
it('RP1, D-O, REP-1: "Spent in <Month>", the figure, and the rate a day over the days so far', async () => {
  const {setMockTranslations} = require('../../../../harness/mocks/reactI18next') as {
    setMockTranslations: (entries: Record<string, string>) => void;
  }; // the mocked module's own export
  setMockTranslations({'reports.spentIn': 'Spent in {{month}}', 'reports.perDay': '{{amount}} a day'});
  const seed = await seedAccounts();
  await createExpense(seed.userId, 'Lunch', 3000, '', seed.snacks, `${todayIsoDay()}T10:00:00`);
  try {
    await show();
    const month = new Date().toLocaleString('en-GB', {month: 'long'});
    const summary = screen.getByTestId('reports-summary');
    expect(within(summary).getByText(`Spent in ${month}`)).toBeTruthy();
    expect(within(summary).getByText(/3,000/)).toBeTruthy();
    const rate = within(summary).getByText(/ a day$/).props['children'] as string; // the companion's own text
    expect(Number(rate.replace(/ a day$/, '').replace(/[^\d.-]/g, ''))).toBeCloseTo(3000 / new Date().getDate(), 1);
    expect(screen.queryByText('reports.total')).toBeNull();
    const scroll = screen.getByTestId('reports-scroll');
    expect(scroll).toContainElement(summary);
    expect(scroll).toContainElement(screen.getByTestId('reports-period'));
  } finally {
    setMockTranslations({});
  }
});

/**
 * NEW-10 (design audit 2026-12): "Spent" came from two sources, the headline
 * from Redux and the money-in card from SQL. Nothing tied them. One value
 * feeds both now (with Pro, the month's whole sum), so even when the two
 * reads disagree the screen says one figure.
 */
it('NEW-10: the headline, its rate a day and the money-in card say one Spent, even when the reads differ', async () => {
  const {setMockTranslations} = require('../../../../harness/mocks/reactI18next') as {
    setMockTranslations: (entries: Record<string, string>) => void;
  }; // the mocked module's own export
  const articulation = require('../../../../../src/ui/hooks/usePeriodArticulation') as {
    usePeriodArticulation: () => unknown;
  }; // the module's own export, spied on
  setMockTranslations({'reports.perDay': '{{amount}} a day'});
  const seed = await seedAccounts();
  // Redux (the entries list) holds 3,000; the month's whole sum says 4,321.
  await createExpense(seed.userId, 'Lunch', 3000, '', seed.snacks, `${todayIsoDay()}T10:00:00`);
  jest.spyOn(articulation, 'usePeriodArticulation').mockReturnValue({
    netWorthChange: 5679,
    received: 10_000,
    spent: 4321,
    kept: 5679,
    revaluations: 0,
    adjustments: 0,
    grossAdjustments: 0,
    moveCount: 0,
    moveTotal: 0,
    holds: true,
  });
  setEntitlement({state: 'subscribed'});
  try {
    await show();
    const summary = screen.getByTestId('reports-summary');
    expect(within(summary).getByText(/4,321/)).toBeTruthy();
    const rate = within(summary).getByText(/ a day$/).props['children'] as string; // the companion's own text
    expect(Number(rate.replace(/ a day$/, '').replace(/[^\d.-]/g, ''))).toBeCloseTo(4321 / new Date().getDate(), 1);
    // The money-in card shows (its money in is read from the same sum) and its Spent is the same figure.
    // (The donut's rows are the entries by category, a different question; they are not "Spent".)
    expect(screen.getByText('reports.moneyIn')).toBeTruthy();
    expect(screen.getAllByText(/^₹4,321(\.00)?$/)).toHaveLength(2);
  } finally {
    setMockTranslations({});
  }
});

// N164 (design audit 2026-12): a month with no spending and no money in has nothing to share, and
// its share button says so and looks it; one entry makes it live.
it('N164: share is disabled on an empty month and live once the month has an entry', async () => {
  const seed = await seedAccounts();
  setEntitlement({state: 'subscribed'});
  await show();
  const shareButton = () => within(screen.getByTestId('app-bar')).getByLabelText('reports.sharePdf');
  expect(shareButton().props['accessibilityState']).toEqual(expect.objectContaining({disabled: true}));
  expect(StyleSheet.flatten(shareButton().props['style'])).toMatchObject({opacity: 0.38});
  await screen.unmount();

  await createExpense(seed.userId, 'Lunch', 300, '', seed.snacks, `${todayIsoDay()}T10:00:00`);
  await show();
  await waitFor(() =>
    expect(shareButton().props['accessibilityState']).toEqual(expect.objectContaining({disabled: false})),
  );
});

// Device pass 2026-12-05: with no budget, "Set a monthly budget" was 38 dp (10 padding around a
// meta line). It is a 48 tall target now.
it('"Set a monthly budget" is a 48 tall target', async () => {
  await show();
  const set = screen.getByRole('button', {name: 'reports.setBudget'});
  expect(Number(StyleSheet.flatten(set.props['style']).minHeight ?? 0)).toBeGreaterThanOrEqual(48);
});

// F56 (manual 2026-12, REP-010): another year's month read "Spent in March 2025" under a title "Mar 2025".
it("names another year's month in the summary as the title does", async () => {
  const {setMockTranslations} = require('../../../../harness/mocks/reactI18next') as {
    setMockTranslations: (entries: Record<string, string>) => void;
  }; // the mocked module's own export
  const {store} = require('../../../../../src/store/store') as typeof import('../../../../../src/store/store');
  const {setMonthSelection} =
    require('../../../../../src/store/slices/monthSelectionSlice') as typeof import('../../../../../src/store/slices/monthSelectionSlice');
  const {formatMonthLabel} =
    require('../../../../../src/platform/dateFormat') as typeof import('../../../../../src/platform/dateFormat');
  const {periodFor} = require('../../../../../src/domain/period') as typeof import('../../../../../src/domain/period');
  const now = new Date();
  setMockTranslations({'reports.spentIn': 'Spent in {{month}}'});
  store.dispatch(setMonthSelection({monthIndex: 2, year: now.getFullYear() - 1}));
  try {
    await show();
    const short = formatMonthLabel(periodFor(`${now.getFullYear() - 1}-03`, 1), 'monthYear');
    expect(within(screen.getByTestId('reports-period')).getByText(short)).toBeTruthy();
    expect(within(screen.getByTestId('reports-summary')).getByText(`Spent in ${short}`)).toBeTruthy();
  } finally {
    store.dispatch(setMonthSelection({monthIndex: now.getMonth(), year: now.getFullYear()}));
    setMockTranslations({});
  }
});

// F90 (manual 2026-12, I-035, REP-009): 2,319.99 over 6 days is 386.665, which a float divide holds as
// 386.66499… and printed "₹386.66 a day". The rate is divided in money units and rounded half up.
it('rounds the rate a day half up, as money is counted', async () => {
  const {setMockTranslations} = require('../../../../harness/mocks/reactI18next') as {
    setMockTranslations: (entries: Record<string, string>) => void;
  }; // the mocked module's own export
  // Only the clock is fixed: a faked setTimeout left the database's queue waiting after this test.
  fakeDateOnly(new Date(2026, 11, 6, 12));
  setMockTranslations({'reports.perDay': '{{amount}} a day'});
  try {
    const seed = await seedAccounts();
    await createExpense(seed.userId, 'Lunch', 2319.99, '', seed.snacks, '2026-12-06T10:00:00');
    await show();
    expect(within(screen.getByTestId('reports-summary')).getByText('₹386.67 a day')).toBeTruthy();
  } finally {
    setMockTranslations({});
    jest.useRealTimers();
  }
});

// F60 (manual 2026-12, A-020, I-041; ruling C18): a month whose refunds outweigh its spending read
// "-₹50" (an ASCII hyphen). It reads as money back, as Home's day headers say it.
it('says a month whose refunds exceed its spending as money back, without a hyphen', async () => {
  const {setMockTranslations} = require('../../../../harness/mocks/reactI18next') as {
    setMockTranslations: (entries: Record<string, string>) => void;
  }; // the mocked module's own export
  setMockTranslations({'refund.back': '{{amount}} back', 'reports.perDay': '{{amount}} a day'});
  const [y, m] = [Number(todayIsoDay().slice(0, 4)), Number(todayIsoDay().slice(5, 7))];
  const earlier = m === 1 ? `${y - 1}-12-10` : `${y}-${String(m - 1).padStart(2, '0')}-10`;
  try {
    const seed = await seedAccounts();
    const lunch = await createExpense(seed.userId, 'Lunch', 130, '', seed.snacks, `${earlier}T10:00:00`);
    await createRefund(lunch, {amount: 50, date: `${todayIsoDay()}T10:00:00`, note: ''});
    await show();
    const summary = screen.getByTestId('reports-summary');
    expect(within(summary).getByText('₹50 back')).toBeTruthy();
    expect(screen.queryByText(/-₹/)).toBeNull();
  } finally {
    setMockTranslations({});
  }
});

// Owner walk 2026-12-12 (Reports ask 3): Trends' first card butted against the tab row. Both tabs'
// content starts the one gap under the tabs (TABS_GAP).
it('Month and Trends start their content the same gap under the tab row', async () => {
  setEntitlement({state: 'subscribed'});
  await show();
  const topOf = (testID: string): unknown =>
    StyleSheet.flatten(screen.getByTestId(testID).props['contentContainerStyle']).paddingTop;
  expect(topOf('reports-scroll')).toBe(TABS_GAP);
  await fireEvent.press(screen.getByText('reports.tabTrends'));
  expect(topOf('trends-body')).toBe(TABS_GAP);
});

// Owner walk 2026-12-12 (Reports ask 1): the run from the figure to the meter and its today line is
// Home's: the meter is the summary's slot, right under the figure. The budget's own row, which opens
// it, follows the meter inside the same block, so no gap opens between the figure and the bar.
it('the budget meter sits right under the figure as on Home, and the budget row follows it', async () => {
  const seed = await seedAccounts();
  await upsertBudget(seed.userId, 40000, {kind: 'month', yearMonth: todayIsoDay().slice(0, 7)});
  await show();
  const summary = screen.getByTestId('reports-summary');
  const meter = within(summary).getByTestId('budget-meter');
  const edit = within(summary).getByTestId('reports-edit-budget');
  // The meter is the summary's first slot: the figure block, then the meter.
  expect(summary.children[1]).toBe(meter);
  expect(summary.children[2]).toBe(edit);
  expect(Number(StyleSheet.flatten(edit.props['style']).minHeight ?? 0)).toBeGreaterThanOrEqual(48);
});

it('without a budget, "Set a monthly budget" sits in the same slot under the figure', async () => {
  await show();
  const summary = screen.getByTestId('reports-summary');
  expect(within(summary).getByRole('button', {name: 'reports.setBudget'})).toBeTruthy();
});
