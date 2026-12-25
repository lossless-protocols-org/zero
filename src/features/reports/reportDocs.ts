import {categoryShare, shareBase} from '../../domain/categoryShare';
import {toDayKey} from '../../domain/dates';
import {amountPerDay, fromMoneyUnits, toMoneyUnits} from '../../domain/money';
import {keptOf, spendingOf} from '../../domain/periodMath';
import {rangeTotal, type TrendPoint} from '../../domain/trends';
import type {ReportBlock, ReportDoc} from '../../pro/reportPdf';
import {formatBalancePlain} from '../../ui/accountWords';

/**
 * What a PDF report says (3.0, plan P12; Pro key `reports`). Pure: the
 * caller hands over the rows and figures its screen shows, the words (the
 * app's language) and the formatters (the app's money and dates), and gets
 * the document the native side draws. So a report holds what the screen it
 * was made from shows and nothing else, and that is tested here, without a
 * phone: no account, no tag, no row from outside the period can reach it
 * unless the caller passes it.
 *
 * Spending is netted exactly as every screen nets it (domain/periodMath, R2):
 * a refund lowers the period it is dated in, under its expense's category.
 */

/**
 * Past this many entries a report lists none: a year of rows is a CSV's job, not forty pages.
 * @internal Used by spendingReportDoc; tests check the limit.
 */
export const MAX_LISTED_ENTRIES = 500;

interface Formatters {
  /** A non-negative amount; a negative one is written here with the minus sign (formatBalancePlain). */
  money: (amount: number) => string;
  /** A stored date as a short day, e.g. "7 Nov". */
  day: (date: string) => string;
  /** A whole percent, as the screen writes one (42 → "42%"). */
  percent: (percent: number) => string;
  /** The currency's decimals, which the average a day is rounded to as the screen rounds it (F90). */
  decimals: number;
}

export interface ReportWords {
  footer: string;
  direction: 'ltr' | 'rtl';
  spendingTitle: string;
  trendsTitle: string;
  spent: string;
  received: string;
  kept: string;
  /** Whole sentences, so each language orders its own words. */
  refundedLine: (amount: string) => string;
  avgPerDay: string;
  budgetLeftLine: (budget: string, left: string) => string;
  budgetOverLine: (budget: string, over: string) => string;
  /** The bills still due that the budget line already holds back, as the screen's meter says. */
  budgetBillsLine: (amount: string) => string;
  /** A share under one percent, as the screen writes it ("<1%"). */
  underOnePercent: string;
  byCategory: string;
  category: string;
  amount: string;
  share: string;
  total: string;
  entries: string;
  date: string;
  title: string;
  refundOf: (title: string) => string;
  uncategorised: string;
  tooManyEntries: (count: number) => string;
  noEntries: string;
  month: string;
  whatStoodOut: string;
}

interface SpendRow {
  title: string;
  amount: number;
  date: string;
  category?: {id: string; name: string};
}

export interface SpendingReportInput {
  /** The days covered, as the screen's header says them. */
  periodLabel: string;
  /** The days the daily average divides by, as the screen does: so far, for a month under way. */
  days: number;
  expenses: readonly SpendRow[];
  /** The refunds dated in the period, each with its expense's title and category. */
  refunds: readonly SpendRow[];
  /** Money in during the period; 0 shows no money-in figures, as on the screen. */
  received: number;
  /**
   * The overall budget of the month as the screen's meter has it (domain/budgetMath
   * budgetStatus, bills still due included), when the screen shows one; a picked range has none.
   */
  budget: {amount: number; exceeded: boolean; over: number; free: number; billsStillDue: number} | null;
  /** A category's name as the app shows it (translated defaults). */
  categoryName: (name: string) => string;
}

/** A category's share as the screen writes it: blank for none, "<1%" under one percent. */
const shareText = (value: number, base: number, words: ReportWords, format: Formatters): string => {
  const share = categoryShare(value, base);
  if (share.kind === 'none') {
    return '';
  }
  return share.kind === 'underOne' ? words.underOnePercent : format.percent(share.percent);
};

/** Net spending per category, largest first; a category whose refunds outweigh its spending is last, negative. */
const byCategory = (
  expenses: readonly SpendRow[],
  refunds: readonly SpendRow[],
  nameOf: (row: SpendRow) => string,
): Array<{name: string; amount: number}> => {
  const units = new Map<string, {name: string; units: number}>();
  const add = (row: SpendRow, sign: 1 | -1): void => {
    const key = row.category?.id ?? '';
    const group = units.get(key) ?? {name: nameOf(row), units: 0};
    group.units += sign * toMoneyUnits(row.amount);
    units.set(key, group);
  };
  expenses.forEach(row => add(row, 1));
  refunds.forEach(row => add(row, -1));
  return [...units.values()]
    .map(group => ({name: group.name, amount: fromMoneyUnits(group.units)}))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
};

/** A month's (or a picked range's) spending as a document: the figures, by category, and every entry. */
/**
 * How many entries `doc` names by title (PD2): the rows of the table under its `entriesHeading`;
 * 0 when it has no such table (no entries, too many to list, or a trends report).
 */
export const entriesListedIn = (doc: ReportDoc, entriesHeading: string): number => {
  const at = doc.blocks.findIndex(block => block.type === 'heading' && block.text === entriesHeading);
  const next = at === -1 ? undefined : doc.blocks[at + 1];
  return next?.type === 'table' ? next.rows.length : 0;
};

export const spendingReportDoc = (input: SpendingReportInput, words: ReportWords, format: Formatters): ReportDoc => {
  const {expenses, refunds, received} = input;
  const spending = spendingOf(expenses, refunds);
  const nameOf = (row: SpendRow): string =>
    row.category ? input.categoryName(row.category.name) : words.uncategorised;
  // Any amount that can be below zero is written with the minus sign, as the screens write it.
  const signed = (amount: number): string => formatBalancePlain(format.money, amount);
  const blocks: ReportBlock[] = [];

  const stats = [
    {label: words.spent, value: signed(spending.spent)},
    {label: words.avgPerDay, value: signed(amountPerDay(spending.spent, input.days, format.decimals))},
  ];
  if (received > 0) {
    stats.push({label: words.received, value: format.money(received)});
    stats.push({label: words.kept, value: formatBalancePlain(format.money, keptOf(received, spending.spent))});
  }
  blocks.push({type: 'stats', items: stats});
  if (spending.refunded > 0) {
    blocks.push({type: 'text', text: words.refundedLine(format.money(spending.refunded))});
  }
  const {budget} = input;
  if (budget !== null && budget.amount > 0) {
    // The screen's meter, word for word: what is free once the bills still due are held back.
    blocks.push({
      type: 'text',
      text: budget.exceeded
        ? words.budgetOverLine(format.money(budget.amount), format.money(budget.over))
        : words.budgetLeftLine(format.money(budget.amount), format.money(budget.free)),
    });
    if (!budget.exceeded && budget.billsStillDue > 0) {
      blocks.push({type: 'text', text: words.budgetBillsLine(format.money(budget.billsStillDue))});
    }
  }

  const categories = byCategory(expenses, refunds, nameOf);
  if (categories.length > 0) {
    const largest = Math.max(...categories.map(category => category.amount), 0);
    const base = shareBase(categories.map(category => category.amount));
    blocks.push({type: 'heading', text: words.byCategory});
    blocks.push({
      type: 'bars',
      rows: categories
        .filter(category => category.amount > 0)
        .map(category => ({
          label: category.name,
          value: format.money(category.amount),
          fraction: largest > 0 ? category.amount / largest : 0,
        })),
    });
    blocks.push({
      type: 'table',
      columns: [
        {title: words.category, align: 'start', weight: 5},
        {title: words.amount, align: 'end', weight: 3},
        {title: words.share, align: 'end', weight: 2},
      ],
      rows: categories.map(category => [
        category.name,
        signed(category.amount),
        shareText(category.amount, base, words, format),
      ]),
      total: [words.total, signed(spending.spent), ''],
    });
  }

  blocks.push({type: 'heading', text: words.entries});
  const listed = [
    ...expenses.map(row => ({row, sign: 1 as const})),
    ...refunds.map(row => ({row, sign: -1 as const})),
  ].sort((a, b) => toDayKey(a.row.date).localeCompare(toDayKey(b.row.date)) || a.sign - b.sign);
  if (listed.length === 0) {
    blocks.push({type: 'text', text: words.noEntries});
  } else if (listed.length > MAX_LISTED_ENTRIES) {
    blocks.push({type: 'text', text: words.tooManyEntries(listed.length)});
  } else {
    blocks.push({
      type: 'table',
      columns: [
        {title: words.date, align: 'start', weight: 2},
        {title: words.title, align: 'start', weight: 5},
        {title: words.category, align: 'start', weight: 3},
        {title: words.amount, align: 'end', weight: 3},
      ],
      rows: listed.map(({row, sign}) => [
        format.day(row.date),
        sign === 1 ? row.title : words.refundOf(row.title),
        nameOf(row),
        signed(sign * row.amount),
      ]),
      total: [words.total, '', '', signed(spending.spent)],
    });
  }

  return {
    title: words.spendingTitle,
    subtitle: input.periodLabel,
    footer: words.footer,
    direction: words.direction,
    blocks,
  };
};

export interface TrendsReportInput {
  /** The stretch covered, e.g. "Dec 2025 – Nov 2026". */
  rangeLabel: string;
  /** The months, oldest first, each with the label the screen gives it. */
  months: ReadonlyArray<{label: string; point: TrendPoint}>;
  /** The facts the screen says about the last finished month, already worded. */
  insights: readonly string[];
  /** The categories' names as the app shows them; spending under any other id is listed as uncategorised. */
  categories: ReadonlyArray<{id: string; name: string}>;
}

/** Several months side by side as a document: month by month, what stood out, and each category across the months. */
export const trendsReportDoc = (input: TrendsReportInput, words: ReportWords, format: Formatters): ReportDoc => {
  const points = input.months.map(month => month.point);
  const sum = (pick: (point: TrendPoint) => number): number =>
    fromMoneyUnits(points.reduce((total, point) => total + toMoneyUnits(pick(point)), 0));
  const spent = sum(point => point.spent);
  const received = sum(point => point.received);
  const signed = (amount: number): string => formatBalancePlain(format.money, amount);
  const blocks: ReportBlock[] = [
    {
      type: 'stats',
      items: [
        {label: words.spent, value: signed(spent)},
        {label: words.received, value: format.money(received)},
        {label: words.kept, value: formatBalancePlain(format.money, keptOf(received, spent))},
      ],
    },
  ];

  const largest = Math.max(...points.map(point => point.spent), 0);
  blocks.push({type: 'heading', text: words.spent});
  blocks.push({
    type: 'bars',
    rows: input.months.map(({label, point}) => ({
      label,
      value: signed(point.spent),
      fraction: largest > 0 ? Math.max(point.spent, 0) / largest : 0,
    })),
  });
  blocks.push({
    type: 'table',
    columns: [
      {title: words.month, align: 'start', weight: 4},
      {title: words.spent, align: 'end', weight: 3},
      {title: words.received, align: 'end', weight: 3},
      {title: words.kept, align: 'end', weight: 3},
    ],
    rows: input.months.map(({label, point}) => [
      label,
      signed(point.spent),
      format.money(point.received),
      signed(point.kept),
    ]),
    total: [words.total, signed(spent), format.money(received), signed(keptOf(received, spent))],
  });

  if (input.insights.length > 0) {
    blocks.push({type: 'heading', text: words.whatStoodOut});
    input.insights.forEach(text => blocks.push({type: 'text', text}));
  }

  // Every category any month names: the listed ones by name, and whatever is left (a category
  // since deleted, a refund whose expense is gone) together, so the rows add up to the total.
  const names = new Map(input.categories.map(category => [category.id, category.name]));
  const totals = new Map<string, number>();
  for (const id of new Set(points.flatMap(point => Object.keys(point.byCategory)))) {
    const name = names.get(id) ?? words.uncategorised;
    // T1: the same range sum the screen's category rows show.
    totals.set(name, (totals.get(name) ?? 0) + toMoneyUnits(rangeTotal(points, id)));
  }
  const rows = [...totals]
    .map(([name, units]) => ({name, total: fromMoneyUnits(units)}))
    .filter(row => row.total !== 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  if (rows.length > 0) {
    const base = shareBase(rows.map(row => row.total));
    blocks.push({type: 'heading', text: words.byCategory});
    blocks.push({
      type: 'table',
      columns: [
        {title: words.category, align: 'start', weight: 5},
        {title: words.amount, align: 'end', weight: 3},
        {title: words.share, align: 'end', weight: 2},
      ],
      rows: rows.map(row => [row.name, signed(row.total), shareText(row.total, base, words, format)]),
      total: [words.total, signed(spent), ''],
    });
  }

  return {
    title: words.trendsTitle,
    subtitle: input.rangeLabel,
    footer: words.footer,
    direction: words.direction,
    blocks,
  };
};
