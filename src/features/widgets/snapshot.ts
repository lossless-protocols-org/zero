import {keptOf} from '../../domain/periodMath';
import {freeOf} from '../../domain/budgetMath';
import type {MoneyFormatSpec} from '../../platform/moneyFormatSpec';
import type {AgainEntry} from './again';
import widgetAssets from '../../../contracts/widget-assets.json';

/**
 * What the home-screen widget shows, as ready-made text (2.8). Pure: the
 * caller supplies the figures, a money formatter and the translated labels,
 * so the widget needs no number formatting of its own and the in-app
 * language override applies to it. Versioned: the native reader refuses an
 * unknown `v` and shows its "open zero" state instead of guessing.
 *
 * Privacy: with amounts hidden, every figure is replaced by "••••" HERE, so
 * no amount is ever written to the widget's storage, and the budget bar is
 * left out (its length would give the figure away). No line changes its words
 * with a hidden figure's sign either: the money-in line always says "Kept".
 */
/** @internal test */
export const WIDGET_SNAPSHOT_VERSION = 1;

export interface WidgetSnapshot {
  v: typeof WIDGET_SNAPSHOT_VERSION;
  state: 'ready' | 'setup';
  /** BCP 47 tag; the widget formats a new month's name with it after a rollover. */
  locale: string;
  /** 'YYYY-MM' and 'YYYY-MM-DD' the figures belong to; older ones read as 0 on the widget. */
  monthKey: string;
  todayKey: string;
  /**
   * The day of the month the user's month starts on, 1 to 28 (3.0, P11; 1 without Pro).
   * `monthKey` names the month it starts in. The widget needs it to know, after midnight
   * and before zero has run, whether a new month has begun and what to call it.
   */
  monthStartDay: number;
  monthLabel: string;
  spentMonth: string;
  spentToday: string;
  /** "₹0": shown for today (and the month) once the date has moved past the snapshot. */
  zero: string;
  /** Budget bar and line; null without a budget, or with amounts hidden. */
  budget: {progress: number; over: boolean; text: string} | null;
  /** "Received ₹50,000 · Kept ₹4,971" once the month has money in. */
  incomeLine: string | null;
  labels: {
    today: string;
    addExpense: string;
    addIncome: string;
    /** What a screen reader says for the figures; with amounts hidden it says so, never the mask (C7). */
    summary: string;
    /**
     * With amounts hidden, the spoken summary with %@ for the month ("%@ spending hidden"), so the
     * native side can say it for a new month after a rollover; "" while amounts show.
     */
    hiddenSummary: string;
    /**
     * With amounts hidden, what a screen reader says for the money-in line ("Money in hidden")
     * instead of its mask (N-56, ruling C7); "" while amounts show (the line is read as written).
     */
    hiddenIncome: string;
  };
  /**
   * Category chips for a one-tap quick add, most used first (at most
   * QUICK_CHIPS). Names only, never amounts, so they show with amounts hidden.
   */
  quick: Array<{id: string; name: string}>;
  /** Every active expense category, quick order first: what Siri and Shortcuts offer (iOS). */
  categories: Array<{id: string; name: string}>;
  /** Where money in goes when it is added from outside the app; null before there is one. */
  incomeCategoryId: string | null;
  /** How money is written (MoneyFormatSpec): formatting rules, never an amount. Null before onboarding. */
  money: MoneyFormatSpec | null;
  /**
   * What the iOS side needs to redo the figures itself after an entry made
   * from Siri, Shortcuts or a control, before zero has run: the raw amounts
   * and the translated templates (%@ / %1$@ placeholders). Null with amounts
   * hidden, so no amount is stored at all (privacy rule).
   */
  live: WidgetLive | null;
  /**
   * "Add again" (iOS): expenses entered often, one tap or phrase adds the same
   * once more. Empty with amounts hidden (each carries its amount).
   */
  again: WidgetAgain[];
  /** The latest expense, for "repeat my last expense"; null with amounts hidden. */
  last: WidgetAgain | null;
  /**
   * Placeholder figures for the widget picker's generated preview (Android
   * 15+): in the user's currency and language, never the user's own numbers.
   */
  preview: {spentMonth: string; spentToday: string; budgetText: string};
  computedAt: number;
}

interface WidgetLive {
  spentMonth: number;
  spentToday: number;
  received: number;
  budget: number | null;
  /** Bills still due this month, so a figure redone outside the app is still Home's "Free". */
  billsStillDue: number;
  templates: {
    left: string;
    over: string;
    back: string;
    received: string;
    overReceived: string;
    summary: string;
  };
}

interface WidgetAgain {
  /** What it was for; the category's name when it had no title of its own. */
  title: string;
  categoryId: string;
  categoryName: string;
  amount: number;
  /** The amount as the app writes it ("₹20"). */
  amountText: string;
  /** The account the repeated entry was paid from, so the copy lands there too (F34); null when unknown. */
  accountId: string | null;
}

/** How many category chips the widget can show at most. */
const QUICK_CHIPS = 4;

/**
 * The made-up month the picker preview shows: the same figures the native
 * fallbacks use (contracts/widget-assets.json, one source for all three).
 */
const PREVIEW = widgetAssets.preview;

interface WidgetFigures {
  monthKey: string;
  todayKey: string;
  monthStartDay: number;
  monthLabel: string;
  locale: string;
  /** Net of refunds (R2). */
  spentMonth: number;
  spentToday: number;
  received: number;
  /** The month's overall budget in force, or null. */
  budget: number | null;
  /** Recurring expenses still due this month (Pro, as Home's budget card reads them; 0 otherwise). */
  billsStillDue: number;
  /** Expense categories in quick-add order, names already translated. */
  quick: ReadonlyArray<{id: string; name: string}>;
  incomeCategoryId: string | null;
  /** Entries to offer again, and the latest one (pickAgain / pickLast). */
  again: ReadonlyArray<AgainEntry>;
  last: AgainEntry | null;
  /** The money rules for these figures (MoneyFormatSpec); null if they could not be read. */
  money: MoneyFormatSpec | null;
  hideAmounts: boolean;
  now: number;
}

interface WidgetText {
  /** Money as the app shows it (symbol, grouping, decimals). */
  money: (amount: number) => string;
  /** Net spend: a negative day reads as money back ("₹62 back"). */
  spend: (amount: number) => string;
  today: string;
  addExpense: string;
  addIncome: string;
  hidden: string;
  /** The spoken summary with amounts hidden, %@ for the month ("%@ spending hidden"). */
  hiddenSummary: string;
  /** The money-in line as spoken with amounts hidden ("Money in hidden"). */
  hiddenIncome: string;
  left: (amount: string) => string;
  over: (amount: string) => string;
  incomeLine: (received: string, kept: number, keptText: string) => string;
  summary: (month: string, spent: string, today: string) => string;
  /** The same sentences with %@ / %1$@ in place of every figure, for the iOS side. */
  templates: WidgetLive['templates'];
}

/** Puts the month into a "%@" template, as the native side does after a rollover. */
const fill = (template: string, month: string): string => template.split('%@').join(month);

/** The snapshot for a device with no user yet: the widget shows "Open zero to start". */
export const setupSnapshot = (locale: string, now: number): WidgetSnapshot => ({
  v: WIDGET_SNAPSHOT_VERSION,
  state: 'setup',
  locale,
  monthKey: '',
  todayKey: '',
  monthStartDay: 1,
  monthLabel: '',
  spentMonth: '',
  spentToday: '',
  zero: '',
  budget: null,
  incomeLine: null,
  labels: {today: '', addExpense: '', addIncome: '', summary: '', hiddenSummary: '', hiddenIncome: ''},
  quick: [],
  categories: [],
  incomeCategoryId: null,
  money: null,
  live: null,
  again: [],
  last: null,
  preview: {spentMonth: '', spentToday: '', budgetText: ''},
  computedAt: now,
});

export const buildWidgetSnapshot = (f: WidgetFigures, text: WidgetText): WidgetSnapshot => {
  const show = (value: string): string => (f.hideAmounts ? text.hidden : value);
  // Below zero only once rounded to the currency (F89): −0.004 is "₹0", never "₹0 back" or "₹0 over".
  const belowZero = (amount: number): boolean => amount < 0 && text.money(-amount) !== text.money(0);
  const signed = (amount: number): number => (belowZero(amount) ? amount : Math.abs(amount));
  const spentMonth = show(text.spend(signed(f.spentMonth)));
  const spentToday = show(text.spend(signed(f.spentToday)));

  let budget: WidgetSnapshot['budget'] = null;
  if (f.budget !== null && f.budget > 0 && !f.hideAmounts) {
    const left = signed(keptOf(f.budget, f.spentMonth));
    budget = {
      progress: Math.max(0, Math.min(1, f.spentMonth / f.budget)),
      over: left < 0,
      // "left" is Home's "Free": bills still due are already promised (WID-1).
      text: left < 0 ? text.over(text.money(-left)) : text.left(text.money(freeOf(left, f.billsStillDue))),
    };
  }

  const names = new Map(f.quick.map(c => [c.id, c.name]));
  const offer = (entry: AgainEntry): WidgetAgain | null => {
    const categoryName = names.get(entry.categoryId);
    if (categoryName === undefined) {
      return null; // not an active expense category any more
    }
    return {
      title: entry.title || categoryName,
      categoryId: entry.categoryId,
      categoryName,
      amount: entry.amount,
      amountText: text.money(entry.amount),
      accountId: entry.accountId ?? null,
    };
  };
  const again = f.hideAmounts ? [] : f.again.flatMap(entry => offer(entry) ?? []);
  const last = f.hideAmounts || !f.last ? null : offer(f.last);

  // Hidden: always the neutral "kept" form, or "Spent •••• more than came in" would give the figure away.
  const kept = f.hideAmounts ? 0 : signed(keptOf(f.received, f.spentMonth));
  const incomeLine =
    f.received > 0 ? text.incomeLine(show(text.money(f.received)), kept, show(text.money(Math.abs(kept)))) : null;

  return {
    v: WIDGET_SNAPSHOT_VERSION,
    state: 'ready',
    locale: f.locale,
    monthKey: f.monthKey,
    todayKey: f.todayKey,
    monthStartDay: f.monthStartDay,
    monthLabel: f.monthLabel,
    spentMonth,
    spentToday,
    zero: show(text.money(0)),
    budget,
    incomeLine,
    labels: {
      today: text.today,
      addExpense: text.addExpense,
      addIncome: text.addIncome,
      // Amounts hidden: say so, never "••••" (C7, F35).
      summary: f.hideAmounts
        ? fill(text.hiddenSummary, f.monthLabel)
        : text.summary(f.monthLabel, spentMonth, spentToday),
      hiddenSummary: f.hideAmounts ? text.hiddenSummary : '',
      // The money-in line too: its mask is never read out (N-56).
      hiddenIncome: f.hideAmounts ? text.hiddenIncome : '',
    },
    quick: f.quick.slice(0, QUICK_CHIPS).map(({id, name}) => ({id, name})),
    categories: f.quick.map(({id, name}) => ({id, name})),
    incomeCategoryId: f.incomeCategoryId,
    money: f.money,
    live: f.hideAmounts
      ? null
      : {
          spentMonth: f.spentMonth,
          spentToday: f.spentToday,
          received: f.received,
          budget: f.budget !== null && f.budget > 0 ? f.budget : null,
          billsStillDue: Math.max(f.billsStillDue, 0),
          templates: text.templates,
        },
    again,
    last,
    preview: {
      spentMonth: text.money(PREVIEW.spentMonth),
      spentToday: text.money(PREVIEW.spentToday),
      budgetText: text.left(text.money(PREVIEW.budgetLeft)),
    },
    computedAt: f.now,
  };
};
