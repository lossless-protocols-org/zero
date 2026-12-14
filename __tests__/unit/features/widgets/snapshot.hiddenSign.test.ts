/**
 * Owner ruling 2026-12-13 (Wave 12 follow-up, taken on recommendation): with amounts hidden no
 * line may change its words with the sign of a hidden figure, or the words give the figure
 * away. The money-in line always takes the neutral "kept" form ("Kept ••••", never "Spent ••••
 * more than came in"); the month and today figures are the bare mask (never "•••• back"); the
 * budget line is left out (over and left would differ). The native readers only show what this
 * writes (iOS redoes figures only from `live`, which is null while hidden).
 */
import {buildWidgetSnapshot} from '../../../../src/features/widgets/snapshot';

type WidgetFigures = Parameters<typeof buildWidgetSnapshot>[0];
type WidgetText = Parameters<typeof buildWidgetSnapshot>[1];

const money = (amount: number): string => `₹${amount}`;
const text: WidgetText = {
  money,
  spend: amount => (amount < 0 ? `${money(-amount)} back` : money(amount)),
  today: 'Today',
  addExpense: 'Add expense',
  addIncome: 'Money in',
  hidden: '••••',
  hiddenSummary: '%@ spending hidden',
  hiddenIncome: 'Money in hidden',
  left: amount => `${amount} left`,
  over: amount => `${amount} over budget`,
  incomeLine: (received, kept, keptText) =>
    kept >= 0
      ? `Money in ${received} · Kept ${keptText}`
      : `Money in ${received} · Spent ${keptText} more than came in`,
  summary: (month, spent, today) => `${month}: ${spent} spent. Today: ${today}.`,
  templates: {
    left: '%@ left',
    over: '%@ over budget',
    back: '%@ back',
    received: 'Money in %1$@ · Kept %2$@',
    overReceived: 'Money in %1$@ · Spent %2$@ more than came in',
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
  received: 10_000,
  budget: 5000,
  billsStillDue: 0,
  quick: [],
  incomeCategoryId: null,
  again: [],
  last: null,
  money: null,
  hideAmounts: true,
  now: 0,
  ...over,
});

/** Every text the widget is given with this figure set, as one comparable value. */
const words = (s: ReturnType<typeof buildWidgetSnapshot>) => ({
  spentMonth: s.spentMonth,
  spentToday: s.spentToday,
  budget: s.budget,
  incomeLine: s.incomeLine,
  summary: s.labels.summary,
});

it('hidden: spending more than came in reads the same as spending less', () => {
  const under = buildWidgetSnapshot(figures({spentMonth: 4500}), text);
  const over = buildWidgetSnapshot(figures({spentMonth: 14_500}), text);
  expect(over.incomeLine).toBe('Money in •••• · Kept ••••');
  expect(words(over)).toEqual(words(under));
});

it('hidden: money back (a negative month or day) reads the same as money spent', () => {
  const spent = buildWidgetSnapshot(figures(), text);
  const back = buildWidgetSnapshot(figures({spentMonth: -300, spentToday: -62}), text);
  expect([back.spentMonth, back.spentToday]).toEqual(['••••', '••••']);
  expect(words(back)).toEqual(words(spent));
});

it('hidden: over budget reads the same as under budget (no budget line at all)', () => {
  const under = buildWidgetSnapshot(figures({spentMonth: 4500}), text);
  const over = buildWidgetSnapshot(figures({spentMonth: 9000, received: 0}), text);
  expect(over.budget).toBeNull();
  expect(under.budget).toBeNull();
});

it('shown: the words still follow the figures', () => {
  const over = buildWidgetSnapshot(figures({hideAmounts: false, spentMonth: 14_500}), text);
  expect(over.incomeLine).toBe('Money in ₹10000 · Spent ₹4500 more than came in');
});
