/**
 * Home's budget card as a meter (ZERO_3.0_TO_FIX_APPROVED A5): the card is the
 * budget divided into spent, free and bills still due, with one line under it.
 * Every state the approved design lists is rendered here from the figures
 * `budgetStatus` gives, so the card and the maths cannot drift apart.
 * Phase 2 (B1 spec C): colours are asserted by role (attention, owed,
 * positiveFill), no longer by hue name.
 * Phase 7 (D-J, P5-L6): the meter's word is "Left" (`home.meterLeft`), not
 * "Free", which is also the plan's name.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import {fireEvent, screen, within} from '@testing-library/react-native';
import {BudgetMeter} from '../../../../src/ui/molecules/BudgetMeter';
import {budgetStatus} from '../../../../src/domain/budgetMath';
import {renderWithTheme, themeColors} from '../../../harness/render';
import {setMockTranslations} from '../../../harness/mocks/reactI18next';

/** The hatch is hidden from screen readers (it says nothing); the queries look for it anyway. */
const HIDDEN = {includeHiddenElements: true};

// The currency comes from the session; the meter only needs a formatter.
jest.mock('../../../../src/ui/hooks/useFormatAmount', () => ({useFormatAmount: () => (n: number) => `₹${n}`}));
jest.mock('react-i18next', () => require('../../../harness/mocks/reactI18next'));

const mockWindow = {width: 360, height: 800, scale: 2, fontScale: 1};
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

beforeAll(() => {
  setMockTranslations({
    'home.amountLeftToday': '{{amount}} left today',
    'home.amountOverToday': '{{amount}} over today',
    'home.meterBillsDue': 'Bills due {{amount}}',
    'home.meterLeftOf': '{{amount}} left of {{budget}}',
    'home.meterOverOf': '{{amount}} over the {{budget}} budget',
    'home.meterHeldForBills': '{{amount}} held for bills',
    'home.meterUnderOf': '{{amount}} under the {{budget}} budget',
  });
});

beforeEach(() => {
  mockWindow.fontScale = 1;
});

/** A 30,000 budget on day 11 of 30, as Home reads it. */
const status = (over: Partial<Parameters<typeof budgetStatus>[0]> = {}) =>
  budgetStatus({
    budget: 30000,
    spent: 18400,
    spentToday: 100,
    dayOfMonth: 11,
    daysInMonth: 30,
    isCurrentMonth: true,
    billsStillDue: 3200,
    ...over,
  });

const onBillsPress = jest.fn();
const renderMeter = (meterStatus: ReturnType<typeof budgetStatus>, isCurrentMonth = true) =>
  renderWithTheme(<BudgetMeter status={meterStatus} isCurrentMonth={isCurrentMonth} onBillsPress={onBillsPress} />);

/** A part's share of the meter: its flex weight. */
const share = (testID: string): number => Number(StyleSheet.flatten(screen.getByTestId(testID).props['style']).flex);

it('divides the budget into spent, free and bills, with the free amount inside its part', async () => {
  await renderMeter(status());
  expect(share('budget-meter-spent')).toBeCloseTo(61.33, 1);
  expect(share('budget-meter-free')).toBeCloseTo(28, 1);
  expect(share('budget-meter-bills')).toBeCloseTo(10.67, 1);
  // "Spent" has no amount; the month card above shows it.
  expect(within(screen.getByTestId('budget-meter-spent')).getByText('home.meterSpent')).toBeOnTheScreen();
  expect(screen.queryByText('₹18400')).toBeNull();
  // 28% is under the free label's threshold here, so see the wide case below for "inside".
  expect(screen.getByText('₹8400')).toBeOnTheScreen();
  expect(screen.getByText('₹325 left today')).toBeOnTheScreen(); // F103 (C27): was 'Today ₹325 left'
  expect(screen.getByText('Bills due ₹3200')).toBeOnTheScreen();
});

it('puts "Free" and its amount inside the free part when it is wide enough', async () => {
  await renderMeter(status({spent: 9000}));
  const free = within(screen.getByTestId('budget-meter-free'));
  expect(free.getByText('home.meterLeft')).toBeOnTheScreen();
  expect(free.getByText('₹17800')).toBeOnTheScreen();
});

it('reads as one sentence and keeps the bills link reachable', async () => {
  await renderMeter(status({spent: 9000}));
  const card = screen.getByTestId('budget-meter');
  expect(card.props['accessible']).toBe(true);
  expect(card.props['accessibilityLabel']).toBe('₹17800 left of ₹30000, ₹795 left today, ₹3200 held for bills');
  expect(card.props['accessibilityActions']).toEqual([{name: 'bills', label: 'home.meterOpenBills'}]);

  await fireEvent(card, 'accessibilityAction', {nativeEvent: {actionName: 'bills'}});
  expect(onBillsPress).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByRole('button'));
  expect(onBillsPress).toHaveBeenCalledTimes(2);
});

it('moves the free label under the meter when its part is too thin for it', async () => {
  await renderMeter(status({spent: 25000}));
  const free = screen.getByTestId('budget-meter-free');
  expect(share('budget-meter-free')).toBeCloseTo(6, 1);
  expect(within(free).queryByText('home.meterLeft')).toBeNull();
  expect(within(free).queryByText('₹1800')).toBeNull();
  // Still on the card, under the meter.
  expect(screen.getByText('home.meterLeft')).toBeOnTheScreen();
  expect(screen.getByText('₹1800')).toBeOnTheScreen();
});

// F58 (manual-2026-12, A-018, REP-017): a thin spent part had no "Spent" anywhere (this test
// pinned it unlabelled). Too thin for its label, the label goes under the meter, as Left's does.
it('labels a small spent share under the meter', async () => {
  await renderMeter(status({spent: 1500, billsStillDue: 0}));
  expect(share('budget-meter-spent')).toBeCloseTo(5, 1);
  expect(within(screen.getByTestId('budget-meter-spent')).queryByText('home.meterSpent')).toBeNull();
  expect(screen.getByText('home.meterSpent')).toBeOnTheScreen();
});

// F103 (manual-2026-12, I-039, owner ruling C27): the line read "Today ₹X left" with money left
// and "₹0 left today" once used up. It is "₹X left today" everywhere.
it('words the today line the same way over and under budget', async () => {
  await renderMeter(status());
  expect(screen.getByText('₹325 left today')).toBeOnTheScreen();
  expect(screen.queryByText('Today ₹325 left')).toBeNull();
});

it('over budget: no free part, the spent part is orange and the big figure is the amount over', async () => {
  const colors = await themeColors();
  await renderMeter(status({spent: 32500}));
  expect(screen.queryByTestId('budget-meter-free')).toBeNull();
  expect(screen.queryByTestId('budget-meter-bills')).toBeNull();
  const spent = screen.getByTestId('budget-meter-spent');
  expect(StyleSheet.flatten(spent.props['style']).backgroundColor).toBe(colors.attention);
  expect(within(spent).getByText('home.meterOver')).toBeOnTheScreen();
  expect(within(spent).getByText('₹2500')).toBeOnTheScreen();
  expect(screen.queryByText('home.meterSpent')).toBeNull();
  expect(screen.getByTestId('budget-meter').props['accessibilityLabel']).toBe(
    '₹2500 over the ₹30000 budget, ₹100 over today, ₹3200 held for bills',
  );
  // The bills are still owed, and still one tap away.
  expect(screen.getByText('Bills due ₹3200')).toBeOnTheScreen();
});

it("today's share used up reads ₹0 left today, in orange", async () => {
  const colors = await themeColors();
  // 11,600 before today, no bills: 18,400 over 20 days is 920 a day, all of it spent today.
  await renderMeter(status({spent: 12520, spentToday: 920, billsStillDue: 0}));
  const today = screen.getByText('₹0 left today');
  expect(StyleSheet.flatten(today.props['style']).color).toBe(colors.attention);
  expect(screen.queryByText(/^Today/)).toBeNull();
});

it("past today's share reads the amount over today, in orange", async () => {
  const colors = await themeColors();
  await renderMeter(status({spent: 13000, spentToday: 1400, billsStillDue: 0}));
  const today = screen.getByText('₹480 over today');
  expect(StyleSheet.flatten(today.props['style']).color).toBe(colors.attention);
});

it('no bills: no striped part, no bills text, no bills action', async () => {
  await renderMeter(status({billsStillDue: 0}));
  expect(screen.queryByTestId('budget-meter-bills')).toBeNull();
  expect(screen.queryByText(/Bills due/)).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
  const card = screen.getByTestId('budget-meter');
  expect(card.props['accessibilityActions']).toEqual([]);
  expect(card.props['accessibilityLabel']).toBe('₹11600 left of ₹30000, ₹485 left today');
  expect(share('budget-meter-spent') + share('budget-meter-free')).toBeCloseTo(100, 5);
});

/**
 * H7 (design audit 2026-12): a past month under budget read "Free ₹11,600" in
 * green, as if the money were still to spend. It is "Under budget", in the
 * neutral secondary text, under the meter; the parts keep their proportion.
 */
it('a past month has no "today", and under budget reads "Under budget" in neutral', async () => {
  const colors = await themeColors();
  await renderMeter(status({isCurrentMonth: false, spentToday: 0}), false);
  expect(screen.queryByText(/today/i)).toBeNull();
  // Bills belong to the current month only (budgetStatus), so nothing is under the meter.
  expect(screen.queryByText(/Bills due/)).toBeNull();
  expect(screen.getByTestId('budget-meter').props['accessibilityLabel']).toBe('₹11600 under the ₹30000 budget');
  expect(screen.queryByText('home.meterLeft')).toBeNull();
  expect(screen.getByText('home.meterUnder')).toBeOnTheScreen();
  expect(within(screen.getByTestId('budget-meter-free')).queryByText('₹11600')).toBeNull();
  const figure = screen.getByText('₹11600');
  expect(StyleSheet.flatten(figure.props['style']).color).toBe(colors.secondaryText);
  expect(share('budget-meter-free')).toBeCloseTo(38.67, 1);
});

it('a past month over budget still reads "Over"', async () => {
  await renderMeter(status({isCurrentMonth: false, spentToday: 0, spent: 32500}), false);
  expect(screen.getByText('home.meterOver')).toBeOnTheScreen();
  expect(screen.queryByText('home.meterUnder')).toBeNull();
});

it('at large system text every label drops below the meter', async () => {
  mockWindow.fontScale = 1.5;
  await renderMeter(status({spent: 9000}));
  expect(within(screen.getByTestId('budget-meter-free')).queryByText('₹17800')).toBeNull();
  expect(within(screen.getByTestId('budget-meter-spent')).queryByText('home.meterSpent')).toBeNull();
  expect(screen.getByText('home.meterLeft')).toBeOnTheScreen();
  expect(screen.getByText('₹17800')).toBeOnTheScreen();
  expect(screen.getByText('₹795 left today')).toBeOnTheScreen(); // F103 (C27): was 'Today ₹795 left'
});

// Device pass 2026-12-05: "Bills due" was a meta line with a 12 slop, 42 dp at best, and its row
// is only as tall as the link, so Android clipped the slop. The link itself is 48 tall.
it('the bills link is a 48 tall target', async () => {
  await renderMeter(status({spent: 9000}));
  const link = screen.getByRole('button');
  expect(Number(StyleSheet.flatten(link.props['style']).minHeight ?? 0)).toBeGreaterThanOrEqual(48);
});

// Owner walk 2026-12-12 (Coming up r2): the bills part's stripes are the shared Hatch, the one
// "striped = planned" pattern planned rows reuse.
it('stripes the bills part with the shared hatch', async () => {
  await renderMeter(status());
  const bills = screen.getByTestId('budget-meter-bills');
  expect(within(bills).getByTestId('hatch-stripes', HIDDEN)).toBeTruthy();
});
