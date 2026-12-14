/**
 * N-56 (launch fix run, Wave 12; ruling C7 extended): with amounts hidden the snapshot carries
 * the spoken money-in line ("Money in hidden") next to the masked one, as it carries the
 * spoken summary; with amounts shown it carries "" and the line is spoken as written.
 */
import {buildWidgetSnapshot, setupSnapshot} from '../../../../src/features/widgets/snapshot';

type WidgetFigures = Parameters<typeof buildWidgetSnapshot>[0];
type WidgetText = Parameters<typeof buildWidgetSnapshot>[1];

const money = (amount: number): string => `₹${amount}`;
const text: WidgetText = {
  money,
  spend: money,
  today: 'Today',
  addExpense: 'Add expense',
  addIncome: 'Money in',
  hidden: '••••',
  hiddenSummary: '%@ spending hidden',
  hiddenIncome: 'Money in hidden',
  left: amount => `${amount} left`,
  over: amount => `${amount} over budget`,
  incomeLine: (received, _kept, keptText) => `Received ${received} · Kept ${keptText}`,
  summary: (month, spent, today) => `${month}: ${spent} spent. Today: ${today}.`,
  templates: {
    left: '%@ left',
    over: '%@ over budget',
    back: '%@ back',
    received: 'Received %1$@ · Kept %2$@',
    overReceived: 'Received %1$@ · %2$@ over',
    summary: '%1$@: %2$@ spent. Today: %3$@.',
  },
};

const figures = (over: Partial<WidgetFigures> = {}): WidgetFigures => ({
  monthKey: '2026-11',
  todayKey: '2026-11-06',
  monthStartDay: 1,
  monthLabel: 'November',
  locale: 'en-IN',
  spentMonth: 4500,
  spentToday: 120,
  received: 80_000,
  budget: null,
  billsStillDue: 0,
  quick: [],
  incomeCategoryId: null,
  again: [],
  last: null,
  money: null,
  hideAmounts: false,
  now: 0,
  ...over,
});

it('amounts hidden: the line shows the mask and its spoken form says hidden', () => {
  const s = buildWidgetSnapshot(figures({hideAmounts: true}), text);
  expect(s.incomeLine).toBe('Received •••• · Kept ••••');
  expect(s.labels.hiddenIncome).toBe('Money in hidden');
});

it('amounts shown: no spoken replacement, the line is read as written', () => {
  const s = buildWidgetSnapshot(figures(), text);
  expect(s.incomeLine).toBe('Received ₹80000 · Kept ₹75500');
  expect(s.labels.hiddenIncome).toBe('');
});

it('the setup state carries an empty one', () => {
  expect(setupSnapshot('en', 0).labels.hiddenIncome).toBe('');
});
